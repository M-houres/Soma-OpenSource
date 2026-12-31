import {
  createLogger,
  diagnosticErrorFields,
  errorLogFields,
  type DiagnosticOperation
} from '@aipoch/diagnostics/node'
import { hasImmutableExecutionFileEvidenceReference } from '../../shared/execution-file-evidence'
import type { LoadAllSessionsResult } from '../../shared/session-persistence'
import { type ApplicationModuleBuilder } from '../application-runtime'
import { ComputeJobResultDeliveryAdapter } from '../background-result-delivery/compute-adapter'
import { broadcastJobUpdated, createComputeIpcModule, toJobSummary } from '../compute/ipc'
import { createComputeJobRuntime } from '../compute/job-runtime'
import { QUIT_SHUTDOWN_BUDGET_MS } from '../lifecycle-shutdown'
import { trackLifecycleSettlement } from '../lifecycle-settlement'
import type { NativeTranslator } from '../locale/main-process-messages'
import type { NotificationInboxRecord } from '../notifications/notification-inbox-controller'
import {
  reconcileComputeJobFileEvidence,
  recoverPublishedComputeJobFileEvidence,
  settleComputeJobFileEvidence
} from '../notebook/working-file-observer'
import { selectSessionDetailsStartupCandidates } from '../session-details/startup-catalog'
import { resolveDataRoot } from '../storage-root'
import { retryComputeResultDelivery } from './compute-result-delivery-retry'

export async function composeComputeRecovery({
  markComputeResultAuthorityReady,
  computeJobResultDelivery,
  loadAllSessions,
  startupSessionDetails,
  computeIpcModule,
  computeService,
  connectionBroker,
  jobDeletionOwner,
  jobRepository,
  operationRepository,
  hostRepository,
  dataRoot,
  notificationInbox,
  translate,
  modules,
  composition
}: {
  markComputeResultAuthorityReady: () => void
  computeJobResultDelivery: ComputeJobResultDeliveryAdapter
  loadAllSessions: () => Promise<LoadAllSessionsResult>
  startupSessionDetails: { current: LoadAllSessionsResult['sessions'] | undefined }
  computeIpcModule: ReturnType<typeof createComputeIpcModule>
  computeService: ReturnType<typeof createComputeIpcModule>['computeService']
  connectionBroker: import('../compute/connection-broker').ComputeConnectionBroker
  jobDeletionOwner: import('@aipoch/compute/node').ComputeJobDeletionOwner
  jobRepository: import('../compute/job-repository').ComputeJobRepository
  operationRepository: import('../compute/compute-job-operation-repository').ComputeJobOperationRepository
  hostRepository: import('../compute/repository').ComputeHostRepository
  dataRoot: ReturnType<typeof resolveDataRoot>
  notificationInbox: Readonly<{ record(input: NotificationInboxRecord): Promise<void> }>
  translate: NativeTranslator
  modules: ApplicationModuleBuilder
  composition: DiagnosticOperation
}): Promise<void> {
  // Start the JobPoller wired to the shared broadcaster only after Project runtime quiescence and
  // Side Chat ownership are available. Queue startup loads the Session catalog, which may first need
  // to finish a pending Project deletion through those owners before restoring concurrency limits.
  await modules.add(
    {
      computeService,
      connectionBroker,
      jobDeletionOwner,
      hostRepository,
      jobRepository,
      operationRepository,
      storageRoot: dataRoot
    },
    (dependencies) => {
      const jobPoller = createComputeJobRuntime(dependencies, {
        onCancellationFailed: async (job, failure) => {
          const host = await hostRepository.get(job.provider_id).catch(() => null)
          await computeJobResultDelivery.observeCancellationFailure(
            await toJobSummary(job, host?.displayName ?? job.provider_id, dataRoot),
            failure
          )
        },
        broadcast: (summary) => {
          void (async () => {
            let owned = false
            try {
              await computeJobResultDelivery.observeNotification(summary)
              owned = await computeJobResultDelivery.hasDeliveryPath(summary.job_id)
            } catch (error) {
              createLogger('agent-result-delivery').warn(
                'Compute Job result delivery observation failed',
                diagnosticErrorFields(error)
              )
              return
            }
            broadcastJobUpdated(
              owned ? { ...summary, result_delivery_path: 'agent-result-delivery' } : summary
            )
          })()
        }
      })
      return {
        name: 'compute-job-runtime',
        capability: undefined,
        start: async () => {
          // The renderer only needs the Session catalog and a live poller for first interaction.
          // Historical file-evidence repair and result re-delivery can finish in the background;
          // background delivery still waits on markComputeResultAuthorityReady before dispatching.
          composition.phase('session-catalog')
          await Promise.all([
            jobPoller.start(),
            loadAllSessions()
              .then((catalog) => {
                startupSessionDetails.current = selectSessionDetailsStartupCandidates(catalog)
              })
              .catch((error) => {
                createLogger('session-persistence').warn(
                  'Startup Session hydration failed',
                  errorLogFields(error)
                )
              })
          ])
          // The Compute repository, poller and Session catalog are now live. From this point a new
          // Compute result has everything it needs to be delivered, so release background-result
          // delivery instead of holding it behind historical repair below. The old code marked
          // authority only after replaying every historical result; one slow or failed historical
          // job therefore delayed delivery of results created in the current session.
          markComputeResultAuthorityReady()
          void trackLifecycleSettlement(
            (async () => {
              composition.phase('compute-file-evidence')
              try {
                const owners = await jobRepository.listOwners()
                const jobs = (
                  await Promise.all(owners.map((owner) => jobRepository.findByOwner(owner)))
                ).flat()
                for (const [index, job] of jobs.entries()) {
                  if (
                    job.status !== 'error' ||
                    hasImmutableExecutionFileEvidenceReference(job.file_evidence)
                  ) {
                    continue
                  }
                  const fileEvidence = await recoverPublishedComputeJobFileEvidence({
                    storageRoot: dataRoot,
                    projectId: job.project_id,
                    sessionId: job.session_id,
                    jobId: job.job_id,
                    producerRunId: job.producer_run_id
                  })
                  if (!fileEvidence) continue
                  const updated = await jobRepository.update(job.job_id, { fileEvidence })
                  jobs[index] = updated
                  await settleComputeJobFileEvidence({
                    storageRoot: dataRoot,
                    projectId: job.project_id,
                    sessionId: job.session_id,
                    jobId: job.job_id,
                    producerRunId: job.producer_run_id,
                    fileEvidence
                  }).catch((error) =>
                    createLogger('compute:file-evidence').warn(
                      'Recovered Compute Job file-evidence receipt remains for reconciliation.',
                      { jobId: job.job_id, ...errorLogFields(error) }
                    )
                  )
                }
                await reconcileComputeJobFileEvidence(dataRoot, jobs)
              } catch (error) {
                createLogger('compute:file-evidence').warn(
                  'Compute Job file-evidence startup reconciliation failed closed.',
                  diagnosticErrorFields(error)
                )
              }
              composition.phase('compute-result-delivery')
              const recoverWaitingResults = async (): Promise<void> => {
                await computeJobResultDelivery.takeOver(
                  await computeIpcModule.handlers.jobsList({ nonTerminal: true })
                )
                await computeJobResultDelivery.recoverWaiting(async (jobId) => {
                  const job = await jobRepository.get(jobId)
                  if (!job) return undefined
                  const host = await hostRepository.get(job.provider_id).catch(() => null)
                  return toJobSummary(job, host?.displayName ?? job.provider_id, dataRoot)
                })
              }
              try {
                await recoverWaitingResults()
              } catch (error) {
                const deliveryLog = createLogger('agent-result-delivery')
                deliveryLog.warn(
                  'Compute Job result delivery recovery failed; retrying in background',
                  diagnosticErrorFields(error)
                )
                void trackLifecycleSettlement(
                  retryComputeResultDelivery({
                    recover: recoverWaitingResults,
                    onRetry: (attempt, retryError) =>
                      deliveryLog.warn('Compute Job result delivery recovery retry failed', {
                        attempt,
                        ...diagnosticErrorFields(retryError)
                      }),
                    onExhausted: async (finalError) => {
                      deliveryLog.error(
                        'Compute Job result delivery recovery needs user attention',
                        diagnosticErrorFields(finalError)
                      )
                      try {
                        const recoveryDay = new Date().toISOString().slice(0, 10)
                        await notificationInbox.record({
                          dedupeKey: `compute-result-delivery:startup-recovery:${recoveryDay}`,
                          kind: 'task.failed',
                          source: 'compute',
                          originId: 'compute-result-delivery-startup',
                          title: translate('Some task results need attention'),
                          summary: translate(
                            'Some completed Compute jobs could not be brought back into their conversation automatically. The results are still safe. Reopen Soma or open the job in Compute to continue.'
                          )
                        })
                      } catch (notificationError) {
                        deliveryLog.warn(
                          'Could not record Compute result delivery attention notice',
                          diagnosticErrorFields(notificationError)
                        )
                      }
                    }
                  }).catch((retryRunError) => {
                    deliveryLog.error(
                      'Compute Job result delivery retry runner failed',
                      diagnosticErrorFields(retryRunError)
                    )
                  }),
                  { owner: 'other' }
                )
              }
            })(),
            { owner: 'other' }
          )
        },
        disposeTimeoutMs: QUIT_SHUTDOWN_BUDGET_MS,
        dispose: () => jobPoller.stop()
      }
    }
  )
  composition.phase('compute-runtime-ready')
}
