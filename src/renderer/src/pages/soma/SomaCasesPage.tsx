import {
  Activity,
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  BookOpen,
  Boxes,
  ChevronDown,
  ChevronRight,
  Clock3,
  Database,
  Download,
  Dna,
  FlaskConical,
  LoaderCircle,
  LogIn,
  PlayCircle,
  Search,
  ShieldCheck,
  X,
  Wrench
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { ErrorNotice } from '@/components/error-notice'
import { DiagnosticDetails } from '@/components/diagnostic-details'
import { AgentMarkdown } from '@/components/streamdown/AgentMarkdown'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'
import { errorDetail } from '@/lib/error-detail'
import { presentUserFacingError, userFacingErrorMessage } from '@/lib/user-facing-error'
import { useNavigationStore } from '@/stores/navigation-store'
import { useProjectStore } from '@/stores/project-store'
import { findMostRecentSessionId, useSessionStore } from '@/stores/session-store'
import { openSessionReplay } from '@/pages/workspace/workspace-session-actions'

import {
  somaCaseRequiresCommerceEntitlement,
  type SomaCaseCatalogEntry,
  type SomaCasePackageProgress,
  type SomaCasePublicPreview,
  type SomaCaseRunSnapshot
} from '../../../../shared/soma-cases'
import { somaCasePublicPreview } from '../../../../shared/soma-case-public-previews.generated'
import type { SomaCommerceCaseAccess } from '../../../../shared/soma-commerce'

import { SomaPageShell } from './SomaPageShell'
import { SomaCaseWorkbench } from './SomaCaseWorkbench'
import { somaCaseCover } from './soma-case-covers'
import { getSomaCaseCatalogSnapshot, loadSomaCaseCatalog } from './soma-case-catalog-cache'
import { useSomaCaseDeepLinkStore } from './soma-case-deep-link-store'
import { useSomaPublicConfig } from './soma-public-config-context'
import { isSomaCaseStoreEnabled } from './soma-case-store-gate'
import { useSomaAccountGate } from './soma-account-gate-context'

type WorkbenchTarget = Readonly<{
  entry: SomaCaseCatalogEntry
  projectId: string
}>

type CaseScope = 'all' | 'imported'

const caseKey = (entry: Pick<SomaCaseCatalogEntry, 'id' | 'version'>): string =>
  `${entry.id}@${entry.version}`

const errorMessage = (error: unknown): string => userFacingErrorMessage(error)

const formatVerifiedDate = (value: string): string => {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString()
}

const difficultyLabel = (difficulty: SomaCaseCatalogEntry['difficulty']): string | undefined => {
  switch (difficulty) {
    case 'beginner':
      return 'Beginner'
    case 'intermediate':
      return 'Intermediate'
    case 'advanced':
      return 'Advanced level'
    default:
      return undefined
  }
}

const caseIsFree = (entry: SomaCaseCatalogEntry): boolean =>
  entry.pricingEligibility === 'free' || entry.commerce?.product?.accessType === 'free'

const pricingLabel = (entry: SomaCaseCatalogEntry): string => {
  if (entry.commerce?.status === 'version-mismatch') return 'Version update required'
  if (entry.commerce?.status === 'service-unavailable') return 'Case service unavailable'
  if (entry.commerce?.status === 'withdrawn') return 'Withdrawn by Soma operations'
  if (!caseIsFree(entry)) return 'Unavailable'
  return 'Free · sign in to claim'
}

const caseDataBytes = (entry: SomaCaseCatalogEntry): number => {
  const sources = entry.research?.dataSources ?? entry.publicPreview?.dataSources ?? []
  return sources.reduce((total, source) => total + source.totalBytes, 0)
}

const hasCaseUpdate = (entry: SomaCaseCatalogEntry): boolean =>
  Boolean(
    entry.importedProjectId && entry.installedVersion && entry.installedVersion !== entry.version
  )

const progressPercent = (progress: SomaCasePackageProgress): number | undefined => {
  if (progress.totalBytes <= 0) return undefined
  return Math.max(
    0,
    Math.min(100, Math.round((progress.downloadedBytes / progress.totalBytes) * 100))
  )
}

const progressLabel = (progress: SomaCasePackageProgress): string => {
  switch (progress.phase) {
    case 'checking':
      return 'Checking entitlement and package metadata'
    case 'downloading':
      return 'Downloading the verified case package'
    case 'verifying':
      return 'Verifying signature and file hashes'
    case 'importing':
      return 'Creating the local research project'
    case 'complete':
      return 'Case package installed'
  }
}

const runLabel = (run: SomaCaseRunSnapshot): string => {
  switch (run.status) {
    case 'passed':
      return 'Last run passed'
    case 'running':
      return 'Running now'
    case 'cancelled':
      return 'Last run cancelled'
    case 'failed':
      return 'Last run failed'
  }
}

const runTone = (status: SomaCaseRunSnapshot['status']): string => {
  switch (status) {
    case 'passed':
      return 'bg-emerald-500'
    case 'running':
      return 'bg-sky-500'
    case 'cancelled':
      return 'bg-amber-500'
    case 'failed':
      return 'bg-destructive'
  }
}

const formatBytes = (bytes: number): string => {
  if (!Number.isFinite(bytes) || bytes < 0) return '—'
  if (bytes < 1024) return `${bytes} B`
  const units = ['KB', 'MB', 'GB', 'TB']
  let value = bytes / 1024
  let unit = units[0]
  for (let index = 1; index < units.length && value >= 1024; index += 1) {
    value /= 1024
    unit = units[index]
  }
  return `${value >= 10 ? value.toFixed(0) : value.toFixed(1)} ${unit}`
}

const exportLabel = (value: 'soma' | 'codex' | 'generic'): string => {
  switch (value) {
    case 'soma':
      return 'Soma'
    case 'codex':
      return 'Codex'
    case 'generic':
      return '通用智能体'
  }
}

const deliverableKindLabel = (
  kind: NonNullable<SomaCaseCatalogEntry['research']>['deliverables'][number]['kind']
): string => {
  switch (kind) {
    case 'research':
      return '研究定义'
    case 'data':
      return '数据说明'
    case 'workflow':
      return '执行资产'
    case 'result':
      return '结果'
    case 'evidence':
      return '证据'
    case 'export':
      return '导出'
  }
}

const CaseResearchDetails = ({
  entry
}: {
  entry: SomaCaseCatalogEntry
}): React.JSX.Element | null => {
  const { t } = useTranslation()
  const research = entry.research
  if (!research) return null
  const dataBytes = research.dataSources.reduce((total, dataset) => total + dataset.totalBytes, 0)

  return (
    <div className="mt-10 space-y-12" data-testid="case-research-details">
      <section>
        <h3 className="text-[19px] font-semibold tracking-[-0.02em] text-text-000">
          {t('Research question')}
        </h3>
        <p
          data-testid="case-research-question"
          className="mt-3 whitespace-pre-wrap rounded-2xl border border-border-300/65 bg-bg-100/45 px-5 py-4 text-[15.5px] leading-[1.9] text-text-100 [overflow-wrap:anywhere]"
        >
          {research.question}
        </p>
      </section>

      <section data-testid="case-research-datasets">
        <div className="flex items-baseline justify-between gap-3">
          <h3 className="text-[19px] font-semibold tracking-[-0.02em] text-text-000">
            {t('Data and sources')}
          </h3>
          {research.dataSources.length > 0 ? (
            <span className="text-xs tabular-nums text-text-300">
              {t('{{count}} sources', { count: research.dataSources.length })} ·{' '}
              {formatBytes(dataBytes)}
            </span>
          ) : null}
        </div>
        {research.dataSources.length > 0 ? (
          <div className="mt-3 divide-y divide-border-300/50 overflow-hidden rounded-2xl border border-border-300/65 bg-bg-000">
            {research.dataSources.map((dataset) => (
              <div key={dataset.id} className="px-5 py-4">
                <p className="text-[14px] font-medium leading-6 text-text-100 [overflow-wrap:anywhere]">
                  {dataset.name}
                </p>
                <p className="mt-1.5 text-[12px] leading-5 text-text-300 [overflow-wrap:anywhere]">
                  {dataset.provider}
                  {dataset.accession ? ` · ${dataset.accession}` : ''}
                </p>
                <p className="mt-1 text-xs leading-5 text-text-300">
                  {dataset.version} · {t('{{count}} files', { count: dataset.fileCount })} ·{' '}
                  {formatBytes(dataset.totalBytes)} · {t('Public access')}
                </p>
              </div>
            ))}
            <p className="px-5 py-4 text-xs leading-5 text-text-300">
              {t(
                'Raw data is downloaded at run time and is not redistributed in the case package.'
              )}
            </p>
          </div>
        ) : null}
      </section>

      <section data-testid="case-research-workflow">
        <div className="flex items-baseline justify-between gap-3">
          <h3 className="text-[19px] font-semibold tracking-[-0.02em] text-text-000">
            {t('Workflow and checks')}
          </h3>
          <span className="text-xs tabular-nums text-text-300">
            {t('{{count}} steps', { count: research.workflow.length })}
          </span>
        </div>
        {research.workflow.length > 0 ? (
          <ol className="mt-3 space-y-2.5">
            {research.workflow.map((step, index) => (
              <li key={step.id}>
                <details className="group rounded-xl border border-border-300/65 bg-bg-000">
                  <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-3.5 outline-none focus-visible:ring-2 focus-visible:ring-primary/20">
                    <span className="grid size-7 shrink-0 place-items-center rounded-full bg-bg-100 text-xs font-semibold tabular-nums text-text-300">
                      {index + 1}
                    </span>
                    <span className="min-w-0 flex-1 truncate font-mono text-[12.5px] font-medium text-text-100">
                      {step.id}
                    </span>
                    <ChevronRight
                      className="size-3 shrink-0 text-text-300 transition-transform group-open:rotate-90"
                      aria-hidden="true"
                    />
                  </summary>
                  <div className="border-t border-border-300/50 px-4 py-4 text-[12px] leading-5 text-text-200">
                    <code className="block break-all font-mono text-xs text-text-300">
                      {step.run}
                    </code>
                    <p className="mt-2 font-medium text-text-300">{t('Success criteria')}</p>
                    <ul className="mt-1 space-y-1">
                      {step.successCriteria.map((criterion) => (
                        <li key={criterion} className="flex gap-1.5">
                          <span className="mt-[6px] size-1 shrink-0 rounded-full bg-text-300" />
                          <span>{criterion}</span>
                        </li>
                      ))}
                    </ul>
                    <p className="mt-2 font-medium text-text-300">{t('Outputs')}</p>
                    <div className="mt-1 flex flex-wrap gap-1">
                      {step.outputs.map((output) => (
                        <code
                          key={output}
                          className="max-w-full truncate rounded bg-bg-100 px-1.5 py-0.5 font-mono text-xs text-text-300"
                          title={output}
                        >
                          {output}
                        </code>
                      ))}
                    </div>
                  </div>
                </details>
              </li>
            ))}
          </ol>
        ) : null}
      </section>

      {research.protocol || research.resultSummary ? (
        <section className="grid gap-2 sm:grid-cols-2">
          {research.protocol ? (
            <details className="rounded-xl border border-border-300/65 bg-bg-000">
              <summary className="flex cursor-pointer list-none items-center gap-2.5 px-4 py-3.5 text-[12.5px] font-medium text-text-100 outline-none focus-visible:ring-2 focus-visible:ring-primary/20">
                <BookOpen className="size-3.5 text-text-300" aria-hidden="true" />
                {t('Research protocol')}
                <ChevronDown className="ml-auto size-3.5 text-text-300" aria-hidden="true" />
              </summary>
              <div className="max-h-[420px] overflow-y-auto border-t border-border-300/50 px-3 py-3">
                <AgentMarkdown content={research.protocol} />
              </div>
            </details>
          ) : null}
          {research.resultSummary ? (
            <details className="rounded-xl border border-border-300/65 bg-bg-000">
              <summary className="flex cursor-pointer list-none items-center gap-2.5 px-4 py-3.5 text-[12.5px] font-medium text-text-100 outline-none focus-visible:ring-2 focus-visible:ring-primary/20">
                <Activity className="size-3.5 text-text-300" aria-hidden="true" />
                {t('Recorded results')}
                <ChevronDown className="ml-auto size-3.5 text-text-300" aria-hidden="true" />
              </summary>
              <div className="max-h-[420px] overflow-y-auto border-t border-border-300/50 px-3 py-3">
                <AgentMarkdown content={research.resultSummary} />
              </div>
            </details>
          ) : null}
        </section>
      ) : null}

      {research.limitations ? (
        <section>
          <h3 className="text-[19px] font-semibold tracking-[-0.02em] text-text-000">
            {t('Limits and applicability')}
          </h3>
          <div className="mt-3 rounded-2xl border border-amber-500/20 bg-amber-500/[0.035] px-5 py-4 text-[13px] leading-[1.85] text-text-200">
            <AgentMarkdown content={research.limitations} />
          </div>
        </section>
      ) : null}

      {research.deliverables.length > 0 ? (
        <section data-testid="case-research-deliverables">
          <div className="flex items-baseline justify-between gap-3">
            <h3 className="text-[19px] font-semibold tracking-[-0.02em] text-text-000">
              {t('Included files')}
            </h3>
            <span className="text-xs tabular-nums text-text-300">
              {t('{{count}} files', { count: research.deliverables.length })}
            </span>
          </div>
          <details className="mt-3 rounded-xl border border-border-300/65 bg-bg-000">
            <summary className="flex cursor-pointer list-none items-center gap-2.5 px-4 py-3.5 text-[12.5px] font-medium text-text-100 outline-none focus-visible:ring-2 focus-visible:ring-primary/20">
              <Boxes className="size-3.5 text-text-300" aria-hidden="true" />
              {t('Show the verified asset inventory')}
              <ChevronDown className="ml-auto size-3.5 text-text-300" aria-hidden="true" />
            </summary>
            <div className="max-h-[360px] overflow-y-auto border-t border-border-300/50 p-2">
              {research.deliverables.map((file) => (
                <div
                  key={file.path}
                  className="flex min-w-0 items-center gap-2 rounded px-1.5 py-1.5 hover:bg-bg-100/60"
                >
                  <span className="w-[54px] shrink-0 text-xs font-medium text-text-300">
                    {deliverableKindLabel(file.kind)}
                  </span>
                  <span
                    className="min-w-0 flex-1 truncate text-[12px] text-text-100"
                    title={file.path}
                  >
                    {file.label}
                  </span>
                  <code
                    className="hidden max-w-[44%] truncate font-mono text-xs text-text-300 sm:block"
                    title={file.path}
                  >
                    {file.path}
                  </code>
                  <span className="w-12 shrink-0 text-right text-xs tabular-nums text-text-300">
                    {formatBytes(file.bytes)}
                  </span>
                </div>
              ))}
            </div>
          </details>
        </section>
      ) : null}

      {research.exports.length > 0 ? (
        <section>
          <h3 className="text-[19px] font-semibold tracking-[-0.02em] text-text-000">
            {t('Export options')}
          </h3>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {research.exports.map((value) => (
              <span
                key={value}
                className="rounded-md border border-border-300/70 bg-bg-000 px-2.5 py-1.5 text-xs font-medium text-text-200"
              >
                {exportLabel(value)}
              </span>
            ))}
          </div>
        </section>
      ) : null}
    </div>
  )
}

// Full-width store detail for a case that has not been claimed yet. This is the product-facing
// equivalent of the public case page: enough substance to judge the case, without shipping or
// revealing any runnable package content.
const CasePublicPreviewSections = ({
  entry,
  preview
}: {
  entry: SomaCaseCatalogEntry
  preview: SomaCasePublicPreview
}): React.JSX.Element => {
  const { t } = useTranslation()
  const cover = somaCaseCover(entry.id, entry.version)
  const dataBytes = preview.dataSources.reduce((total, dataset) => total + dataset.totalBytes, 0)

  return (
    <div className="mt-10 space-y-12" data-testid="case-public-preview">
      <section data-testid="case-public-question">
        <p className="text-xs font-semibold tracking-[0.14em] text-text-300 uppercase">
          {t('Research question')}
        </p>
        <p className="mt-4 max-w-[62ch] text-[clamp(1.12rem,1.55vw,1.42rem)] font-medium leading-[1.7] tracking-[-0.018em] text-text-000 [overflow-wrap:anywhere]">
          {preview.question}
        </p>
      </section>

      <section data-testid="case-public-datasets">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-[22px] font-semibold tracking-[-0.025em] text-text-000">
              {t('Data and sources')}
            </h2>
            <p className="mt-2 max-w-[62ch] text-sm leading-7 text-text-200">
              {t(
                'Raw data is downloaded at run time and is not redistributed in the case package.'
              )}
            </p>
          </div>
          {preview.dataSources.length > 0 ? (
            <p className="text-xs tabular-nums text-text-300">
              {t('{{count}} sources', { count: preview.dataSources.length })} ·{' '}
              {formatBytes(dataBytes)}
            </p>
          ) : null}
        </div>
        {preview.dataSources.length > 0 ? (
          <div className="mt-6 overflow-hidden rounded-2xl border border-border-300/65 bg-bg-000">
            {preview.dataSources.map((dataset, index) => (
              <div
                key={dataset.id}
                className={cn(
                  'grid gap-2 px-5 py-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center',
                  index > 0 && 'border-t border-border-300/55'
                )}
              >
                <div className="min-w-0">
                  <p className="text-[13.5px] font-medium leading-6 text-text-000 [overflow-wrap:anywhere]">
                    {dataset.name}
                  </p>
                  <p className="mt-1 text-xs leading-5 text-text-300 [overflow-wrap:anywhere]">
                    {dataset.provider}
                    {dataset.accession ? ` · ${dataset.accession}` : ''}
                    {dataset.version ? ` · ${dataset.version}` : ''}
                  </p>
                </div>
                <div className="flex items-center gap-3 text-xs text-text-300 sm:justify-end">
                  <span>{t('{{count}} files', { count: dataset.fileCount })}</span>
                  <span className="tabular-nums">{formatBytes(dataset.totalBytes)}</span>
                  <span className="rounded-full border border-border-300/60 px-2 py-0.5 text-xs">
                    {t('Public access')}
                  </span>
                </div>
              </div>
            ))}
          </div>
        ) : null}
      </section>

      <section data-testid="case-public-workflow">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="text-[22px] font-semibold tracking-[-0.025em] text-text-000">
              {t('Workflow and checks')}
            </h2>
            <p className="mt-2 text-sm leading-7 text-text-200">
              {t(
                'The workflow below runs in order and records the success criteria for each step.'
              )}
            </p>
          </div>
          <span className="text-xs tabular-nums text-text-300">
            {t('{{count}} steps', { count: preview.steps.length })}
          </span>
        </div>
        {preview.steps.length > 0 ? (
          <ol className="mt-6">
            {preview.steps.map((step, index) => (
              <li key={step.id} className="relative flex gap-4 pb-7 last:pb-0">
                <div className="flex shrink-0 flex-col items-center">
                  <span className="grid size-9 place-items-center rounded-full border border-border-300/70 bg-bg-000 text-xs font-semibold tabular-nums text-text-100">
                    {String(index + 1).padStart(2, '0')}
                  </span>
                  {index < preview.steps.length - 1 ? (
                    <span className="mt-1 w-px flex-1 bg-border-300/60" aria-hidden="true" />
                  ) : null}
                </div>
                <div className="min-w-0 flex-1 pt-1">
                  <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                    <h3 className="text-[15px] font-semibold leading-6 text-text-000">
                      {step.title}
                    </h3>
                    {step.minutes ? (
                      <span className="inline-flex items-center gap-1 text-xs text-text-300">
                        <Clock3 className="size-3" aria-hidden="true" />
                        {t('{{count}} min', { count: step.minutes })}
                      </span>
                    ) : null}
                  </div>
                  {step.detail ? (
                    <p className="mt-1.5 max-w-[64ch] text-[13px] leading-7 text-text-200">
                      {step.detail}
                    </p>
                  ) : null}
                </div>
              </li>
            ))}
          </ol>
        ) : null}
      </section>

      {cover || preview.resultSummary ? (
        <section data-testid="case-public-results">
          <h2 className="text-[22px] font-semibold tracking-[-0.025em] text-text-000">
            {t('Result preview')}
          </h2>
          <p className="mt-2 max-w-[62ch] text-sm leading-7 text-text-200">
            {t('Recorded results')}
          </p>
          {cover ? (
            <figure className="mt-6 overflow-hidden rounded-2xl border border-border-300/65 bg-bg-000 p-2.5">
              <img
                src={cover.src}
                alt={cover.alt}
                className="w-full rounded-xl object-contain"
                loading="lazy"
              />
              {preview.figureLabel ? (
                <figcaption className="px-2 pt-3 pb-1 text-center text-xs text-text-300">
                  {preview.figureLabel}
                </figcaption>
              ) : null}
            </figure>
          ) : null}
          {preview.resultSummary ? (
            <details className="group mt-4 rounded-xl border border-border-300/65 bg-bg-000">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 text-[13px] font-medium text-text-100 [&::-webkit-details-marker]:hidden">
                {t('Recorded results')}
                <ChevronDown
                  className="size-4 shrink-0 text-text-300 transition-transform group-open:rotate-180 motion-reduce:transition-none"
                  aria-hidden="true"
                />
              </summary>
              <div className="max-h-[620px] overflow-auto border-t border-border-300/55 px-5 py-4 text-[13px] leading-7">
                <AgentMarkdown content={preview.resultSummary} />
              </div>
            </details>
          ) : null}
        </section>
      ) : null}

      <section data-testid="case-public-limits">
        <h2 className="text-[22px] font-semibold tracking-[-0.025em] text-text-000">
          {t('Limits and applicability')}
        </h2>
        {preview.limitations.length > 0 ? (
          <ul className="mt-5 space-y-3">
            {preview.limitations.map((limitation, index) => (
              <li key={`${index}-${limitation.slice(0, 24)}`} className="flex gap-3">
                <span
                  className="mt-[11px] size-1.5 shrink-0 rounded-full bg-text-300"
                  aria-hidden="true"
                />
                <p className="max-w-[64ch] text-[13px] leading-7 text-text-200">{limitation}</p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-3 max-w-[62ch] text-[13px] leading-7 text-text-200">
            {t(
              'Research conclusions remain bounded by the original data, method assumptions, and source terms.'
            )}
          </p>
        )}
      </section>

      {preview.verification ? (
        <section className="flex flex-wrap items-center gap-x-6 gap-y-2 border-t border-border-300/60 pt-6 text-xs text-text-300">
          <span className="inline-flex items-center gap-2 font-medium text-text-100">
            <BadgeCheck className="size-4 text-emerald-700" aria-hidden="true" />
            {t('Machine-run check {{date}}', {
              date: formatVerifiedDate(preview.verification.verifiedAt)
            })}
          </span>
          <span>
            {t('{{count}} steps', { count: preview.counts?.steps ?? preview.steps.length })}
          </span>
          <span>
            {t('{{count}} sources', {
              count: preview.counts?.datasets ?? preview.dataSources.length
            })}
          </span>
          <span>{t('Technical execution check only; not independent scientific review.')}</span>
        </section>
      ) : null}
    </div>
  )
}

const CaseCoverSurface = ({
  entry,
  detailed = false
}: {
  entry: SomaCaseCatalogEntry
  detailed?: boolean
}): React.JSX.Element => {
  const { t } = useTranslation()
  const cover = somaCaseCover(entry.id, entry.version)
  const Icon =
    entry.domain.includes('蛋白') || entry.domain.includes('基因')
      ? Dna
      : entry.domain.includes('临床')
        ? Activity
        : entry.domain.includes('文献') || entry.domain.includes('证据')
          ? BookOpen
          : FlaskConical

  return (
    <div
      className={cn(
        'relative shrink-0 overflow-hidden border-border-300/60 bg-bg-100',
        detailed ? 'aspect-[16/7.2] rounded-[8px] border' : 'aspect-[16/7] border-b'
      )}
    >
      {cover ? (
        <img
          src={cover.src}
          alt={cover.alt}
          loading="lazy"
          decoding="async"
          draggable={false}
          className={cn(
            'absolute inset-0 h-full w-full transition-transform duration-300 ease-out',
            detailed ? 'object-contain' : 'object-cover object-[50%_38%] group-hover:scale-[1.008]'
          )}
        />
      ) : (
        <div className="absolute inset-0 bg-[linear-gradient(135deg,var(--bg-100)_0%,var(--bg-000)_52%,var(--bg-200)_100%)]">
          <div className="absolute inset-0 opacity-[0.045] [background-image:linear-gradient(to_right,currentColor_1px,transparent_1px),linear-gradient(to_bottom,currentColor_1px,transparent_1px)] [background-size:24px_24px] text-text-000" />
          <div className="absolute -right-16 -top-20 size-56 rounded-full border border-border-300/45" />
          <div className="absolute -bottom-24 -left-12 size-64 rounded-full border border-border-300/35" />
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-text-300">
            <span className="grid size-12 place-items-center rounded-xl border border-border-300/70 bg-bg-000/85 shadow-[0_10px_30px_rgb(15_23_42/0.06)] backdrop-blur-sm">
              <Icon className="size-[21px]" strokeWidth={1.3} aria-hidden="true" />
            </span>
            <span className="text-xs font-semibold uppercase tracking-[0.2em] text-text-300">
              {t('Soma research case')}
            </span>
          </div>
        </div>
      )}
      {cover ? (
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/[0.1] via-transparent to-black/[0.02]" />
      ) : null}
      {detailed ? null : (
        <span className="absolute left-3 top-3 inline-flex max-w-[calc(100%-24px)] items-center truncate rounded-md border border-black/5 bg-bg-000/90 px-2.5 py-1.5 text-xs font-semibold leading-none text-text-100 shadow-sm backdrop-blur-md dark:border-white/10">
          {entry.domain}
        </span>
      )}
      {detailed && cover ? (
        <span className="absolute bottom-3 right-3 rounded-md bg-black/55 px-2.5 py-1.5 text-xs font-medium leading-none text-white/90 backdrop-blur-sm">
          {t('Result preview')}
        </span>
      ) : null}
    </div>
  )
}

type CaseActionProps = Readonly<{
  entry: SomaCaseCatalogEntry
  imported: boolean
  access: SomaCommerceCaseAccess | undefined
  busy: boolean
  progress: SomaCasePackageProgress | undefined
  running: boolean
  onImport: () => void
  onClaimFree: () => void
  onLogin: () => void
  onRun: () => void
  onOpenWorkbench: () => void
  onOpenProject: () => void
}>

const CaseActions = ({
  entry,
  imported,
  access,
  busy,
  progress,
  running,
  onImport,
  onClaimFree,
  onLogin,
  onRun,
  onOpenWorkbench,
  onOpenProject
}: CaseActionProps): React.JSX.Element => {
  const { t } = useTranslation()
  const withdrawn = entry.commerce?.status === 'withdrawn'
  const updateAvailable = hasCaseUpdate(entry)
  const installedVersion = entry.installedVersion ?? entry.version
  const percent = progress ? progressPercent(progress) : undefined
  const busyLabel =
    percent !== undefined && progress?.phase === 'downloading'
      ? `${t('Downloading')} ${percent}%`
      : progress
        ? t(progressLabel(progress))
        : t('Opening case...')

  if (imported) {
    return (
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        {updateAvailable ? (
          <Button
            type="button"
            size="sm"
            data-case-action="update"
            disabled={busy || withdrawn}
            onClick={onImport}
            className="h-10 px-4 text-[12px]"
          >
            {busy ? (
              <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Download className="size-3.5" aria-hidden="true" />
            )}
            {busy ? busyLabel : t('Update to {{version}}', { version: entry.version })}
          </Button>
        ) : null}
        <Button
          type="button"
          size="sm"
          variant={updateAvailable ? 'outline' : 'default'}
          data-case-action="open"
          onClick={onOpenProject}
          className="h-10 px-4 text-[12px]"
        >
          {t('Open project')}
          {updateAvailable ? ` · v${installedVersion}` : ''}
          <ArrowRight className="size-4" aria-hidden="true" />
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          data-case-action="run"
          disabled={running || withdrawn}
          onClick={onRun}
          className="h-10 px-4 text-[12px]"
        >
          {running ? (
            <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />
          ) : (
            <PlayCircle className="size-3.5" aria-hidden="true" />
          )}
          {withdrawn ? t('Run blocked') : running ? t('Running...') : t('Run case')}
        </Button>
        <Button
          type="button"
          size="sm"
          data-case-action="workbench"
          onClick={onOpenWorkbench}
          className="h-10 px-4 text-[12px]"
        >
          {t('Open workbench')}
          <ArrowRight className="size-3.5" aria-hidden="true" />
        </Button>
      </div>
    )
  }

  if (withdrawn) {
    return (
      <Button
        type="button"
        size="sm"
        data-case-action="withdrawn"
        disabled
        className="h-10 min-w-[220px] justify-center px-4 text-[12px]"
      >
        {t('Withdrawn by Soma operations')}
      </Button>
    )
  }

  if (access?.access === 'entitled') {
    return (
      <Button
        type="button"
        size="sm"
        data-case-action="import"
        disabled={busy}
        onClick={onImport}
        className="h-10 min-w-[220px] justify-center px-4 text-[12px]"
      >
        {busy ? <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" /> : null}
        {busy ? busyLabel : t('Open case')}
      </Button>
    )
  }

  if (entry.commerce?.status === 'service-unavailable') {
    return (
      <Button
        type="button"
        size="sm"
        data-case-action="service-unavailable"
        disabled
        className="h-10 min-w-[220px] justify-center px-4 text-[12px]"
      >
        {t('Case service unavailable')}
      </Button>
    )
  }

  if (access?.access === 'claimable-free') {
    return (
      <Button
        type="button"
        size="sm"
        data-case-action="claim-free"
        disabled={busy}
        onClick={onClaimFree}
        className="h-10 min-w-[220px] justify-center px-4 text-[12px]"
      >
        {busy ? <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" /> : null}
        {busy ? busyLabel : t('Open case')}
      </Button>
    )
  }

  if (access?.access === 'purchase-required') {
    return (
      <Button
        type="button"
        size="sm"
        data-case-action="unavailable"
        disabled
        className="h-10 min-w-[220px] justify-center px-4 text-[12px]"
      >
        {t('Case is temporarily unavailable')}
      </Button>
    )
  }

  if (access?.access === 'login-required') {
    return (
      <Button
        type="button"
        size="sm"
        data-case-action="login"
        onClick={onLogin}
        className="h-10 min-w-[220px] justify-center px-4 text-[12px]"
      >
        <LogIn className="size-3.5" aria-hidden="true" />
        {t('Sign in to open this case')}
      </Button>
    )
  }

  if (access?.access === 'version-mismatch') {
    return (
      <Button
        type="button"
        size="sm"
        data-case-action="version-unavailable"
        disabled
        className="h-10 min-w-[220px] justify-center px-4 text-[12px]"
      >
        {t('This case version is not available for download')}
      </Button>
    )
  }

  if (access?.access === 'not-configured') {
    return (
      <Button
        type="button"
        size="sm"
        data-case-action="unavailable"
        disabled
        className="h-10 min-w-[220px] justify-center px-4 text-[12px]"
      >
        {t('Case service unavailable')}
      </Button>
    )
  }

  return (
    <Button
      type="button"
      size="sm"
      data-case-action="access-pending"
      disabled
      className="h-10 min-w-[220px] justify-center px-4 text-[12px]"
    >
      {t('Waiting for entitlement check')}
    </Button>
  )
}

type CaseCardProps = Readonly<{
  entry: SomaCaseCatalogEntry
  access: SomaCommerceCaseAccess | undefined
  highlighted: boolean
  onShowDetails: () => void
}>

const CaseCard = ({
  entry,
  access,
  highlighted,
  onShowDetails
}: CaseCardProps): React.JSX.Element => {
  const { t } = useTranslation()
  const priceLabel = t(pricingLabel(entry))
  const dataBytes = caseDataBytes(entry)
  const updateAvailable = hasCaseUpdate(entry)

  return (
    <article
      data-case-key={caseKey(entry)}
      className={cn(
        'group relative flex h-full min-h-[300px] cursor-pointer flex-col overflow-hidden rounded-xl border bg-bg-000 shadow-[0_1px_2px_rgb(15_23_42/0.025)] outline-none transition-[border-color,box-shadow,background-color] duration-150 ease-out hover:border-border-200 hover:bg-bg-100/20 hover:shadow-[0_8px_24px_rgb(15_23_42/0.065)] dark:border-white/[0.08] dark:hover:bg-white/[0.018] dark:hover:shadow-[0_10px_26px_rgb(0_0_0/0.3)]',
        highlighted ? 'border-primary ring-2 ring-primary/25' : 'border-border-300/70'
      )}
    >
      <CaseCoverSurface entry={entry} />
      <div className="flex min-h-0 flex-1 flex-col px-4 pb-4 pt-4">
        <div className="flex min-w-0 items-start gap-1">
          <button
            type="button"
            data-case-detail={caseKey(entry)}
            onClick={onShowDetails}
            className="min-w-0 flex-1 text-left outline-none after:absolute after:inset-0 after:z-10 focus-visible:rounded-sm focus-visible:ring-2 focus-visible:ring-ring/40"
            aria-label={t('Open case details for {{title}}', { title: entry.title })}
          >
            <h3 className="line-clamp-2 text-[15px] font-semibold leading-[22px] tracking-[-0.018em] text-text-000 [overflow-wrap:anywhere]">
              {entry.title}
            </h3>
          </button>
          <span className="pointer-events-none relative z-10 grid size-7 shrink-0 place-items-center rounded-md text-text-300 transition-colors group-hover:text-text-100">
            <ChevronRight className="size-3.5" aria-hidden="true" />
          </span>
        </div>
        <p className="mt-2 line-clamp-2 min-h-[38px] text-[12px] leading-[19px] text-text-300 [overflow-wrap:anywhere]">
          {entry.summary}
        </p>

        <div className="mt-3 flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-text-300">
          {entry.estimatedMinutes ? (
            <span className="inline-flex items-center gap-1">
              <Clock3 className="size-3" aria-hidden="true" />
              {t('{{count}} min', { count: entry.estimatedMinutes })}
            </span>
          ) : null}
          {entry.difficulty ? <span>{t(difficultyLabel(entry.difficulty) ?? '')}</span> : null}
          {dataBytes > 0 ? (
            <span className="inline-flex items-center gap-1">
              <Database className="size-3" aria-hidden="true" />
              {formatBytes(dataBytes)}
            </span>
          ) : null}
          {entry.verification ? (
            <span
              className="inline-flex min-w-0 items-center gap-1 text-emerald-700"
              title={t('Technical execution check only; not independent scientific review.')}
            >
              <BadgeCheck className="size-3 shrink-0" aria-hidden="true" />
              <span className="truncate">{t('Machine-run check')}</span>
            </span>
          ) : null}
          <span
            className={cn(
              'ml-auto shrink-0 font-medium tabular-nums',
              access?.product?.accessType === 'paid' ? 'text-amber-700' : 'text-text-300'
            )}
          >
            {priceLabel}
          </span>
        </div>

        {updateAvailable ? (
          <p className="mt-2 inline-flex w-fit items-center gap-1.5 rounded-md border border-primary/25 bg-primary/[0.06] px-2 py-1 text-xs font-medium text-primary">
            <Download className="size-3" aria-hidden="true" />
            {t('Version {{version}} is available', { version: entry.version })}
          </p>
        ) : null}

        {entry.commerce?.status === 'withdrawn' ? (
          <p
            data-case-withdrawn="true"
            className="mt-2 flex items-center gap-1.5 rounded-md border border-amber-500/25 bg-amber-500/[0.07] px-2 py-1.5 text-xs leading-4 text-amber-800"
          >
            <span className="size-1.5 shrink-0 rounded-full bg-amber-500" />
            <span className="truncate">
              {t(
                'Soma operations withdrew this case. Existing files remain readable and exportable, but new imports and runs are blocked.'
              )}
            </span>
          </p>
        ) : null}
      </div>
    </article>
  )
}

type CaseDetailPageProps = CaseActionProps &
  Readonly<{
    run: SomaCaseRunSnapshot | undefined
    accessError: string | undefined
    actionError: string | undefined
    actionErrorDetail: string | undefined
    onDismissActionError: () => void
    onClose: () => void
  }>

const CaseDetailPage = ({
  entry,
  run,
  imported,
  access,
  accessError,
  actionError,
  actionErrorDetail,
  busy,
  progress,
  running,
  onImport,
  onClaimFree,
  onLogin,
  onRun,
  onOpenWorkbench,
  onOpenProject,
  onDismissActionError,
  onClose
}: CaseDetailPageProps): React.JSX.Element => {
  const { t } = useTranslation()
  const pageRef = useRef<HTMLDivElement>(null)
  const contextMessage = accessError ?? access?.message
  const resourceCount = entry.requiredSkillIds.length + entry.requiredConnectorIds.length
  const preview = entry.publicPreview ?? somaCasePublicPreview(entry.id, entry.version)
  const verificationDate = entry.verification?.verifiedAt ?? preview?.verification?.verifiedAt
  const stepCount = entry.workflowSteps.length || preview?.steps.length || 0
  const updateAvailable = hasCaseUpdate(entry)
  const installedVersion = entry.installedVersion ?? entry.version
  const percent = progress ? progressPercent(progress) : undefined

  useEffect(() => {
    const page = pageRef.current
    if (!page) return
    page.scrollIntoView?.({ block: 'start' })
    const action = page.querySelector<HTMLElement>('[data-case-action]')
    ;(action ?? page).focus()
  }, [entry.id, entry.version])

  return (
    <div
      ref={pageRef}
      data-testid="case-detail-page"
      tabIndex={-1}
      className="mx-auto w-full max-w-[1280px] px-5 pb-16 pt-4 outline-none sm:px-7 lg:px-9"
    >
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-3">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={onClose}
          className="-ml-2 h-8 gap-1.5 px-2 text-xs text-text-200 hover:text-text-000"
        >
          <ArrowLeft className="size-3.5" aria-hidden="true" />
          {t('Back to case store')}
        </Button>
        <span className="truncate text-xs font-medium tracking-[0.02em] text-text-300">
          {entry.domain} · v{entry.version}
        </span>
      </div>

      <header className="mt-8 max-w-[1000px]">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="rounded-full border border-border-300/75 bg-bg-000/80 px-2.5 py-1 text-xs font-medium text-text-200">
            {entry.domain}
          </span>
          {entry.difficulty ? (
            <span className="rounded-full border border-border-300/75 bg-bg-000/80 px-2.5 py-1 text-xs font-medium text-text-200">
              {t(difficultyLabel(entry.difficulty) ?? '')}
            </span>
          ) : null}
          {entry.estimatedMinutes ? (
            <span className="inline-flex items-center gap-1 rounded-full border border-border-300/75 bg-bg-000/80 px-2.5 py-1 text-xs font-medium text-text-200">
              <Clock3 className="size-3" aria-hidden="true" />
              {t('{{count}} min', { count: entry.estimatedMinutes })}
            </span>
          ) : null}
        </div>

        <h1 className="mt-5 max-w-[24ch] text-balance text-[clamp(2.3rem,4.6vw,3.7rem)] font-semibold leading-[1.05] tracking-[-0.05em] text-text-000 [overflow-wrap:anywhere]">
          {entry.title}
        </h1>
        <p className="mt-5 max-w-[68ch] text-[15.5px] leading-[1.9] text-text-200 [overflow-wrap:anywhere]">
          {entry.summary}
        </p>

        <div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-text-300">
          <span className="inline-flex items-center gap-1.5 font-medium text-text-100">
            <span className="size-1.5 rounded-full bg-emerald-500" />
            {imported ? t('Imported into a project') : t(pricingLabel(entry))}
          </span>
          {verificationDate ? (
            <span className="inline-flex items-center gap-1.5">
              <BadgeCheck className="size-3.5 text-emerald-700" aria-hidden="true" />
              {t('Machine-run check {{date}}', {
                date: formatVerifiedDate(verificationDate)
              })}
            </span>
          ) : null}
          {stepCount > 0 ? <span>{t('{{count}} steps', { count: stepCount })}</span> : null}
          {caseDataBytes(entry) > 0 ? (
            <span className="inline-flex items-center gap-1.5 tabular-nums">
              <Database className="size-3.5" aria-hidden="true" />
              {formatBytes(caseDataBytes(entry))}
            </span>
          ) : null}
          {hasCaseUpdate(entry) ? (
            <span className="rounded-full border border-primary/25 bg-primary/[0.06] px-2.5 py-1 font-medium text-primary">
              {t('Version {{version}} is available', { version: entry.version })}
            </span>
          ) : null}
        </div>

        {contextMessage ? (
          <p className="mt-4 max-w-[68ch] text-xs leading-[1.7] text-text-300">{contextMessage}</p>
        ) : null}
      </header>

      <div className="mt-8 min-w-0">
        <article className="min-w-0">
          <figure className="overflow-hidden rounded-[22px] border border-border-300/70 bg-bg-100 shadow-[0_24px_70px_rgb(15_23_42/0.06)] dark:border-white/[0.08] dark:shadow-[0_26px_76px_rgb(0_0_0/0.34)]">
            <CaseCoverSurface entry={entry} detailed />
          </figure>

          <dl className="mt-6 grid overflow-hidden rounded-xl border border-border-300/65 bg-bg-000 sm:grid-cols-2 xl:grid-cols-4">
            <div className="border-b border-border-300/55 px-4 py-3 sm:border-r xl:border-b-0">
              <dt className="text-xs font-medium uppercase tracking-[0.08em] text-text-300">
                {t('Status')}
              </dt>
              <dd className="mt-1.5 text-xs font-semibold text-text-100">
                {imported ? t('Imported into a project') : t(pricingLabel(entry))}
              </dd>
            </div>
            {entry.difficulty ? (
              <div className="border-b border-border-300/55 px-4 py-3 xl:border-b-0 xl:border-r">
                <dt className="text-xs font-medium uppercase tracking-[0.08em] text-text-300">
                  {t('Difficulty')}
                </dt>
                <dd className="mt-1.5 text-xs font-semibold text-text-100">
                  {t(difficultyLabel(entry.difficulty) ?? '')}
                </dd>
              </div>
            ) : null}
            {entry.estimatedMinutes ? (
              <div className="border-b border-border-300/55 px-4 py-3 sm:border-b-0 sm:border-r xl:border-r">
                <dt className="text-xs font-medium uppercase tracking-[0.08em] text-text-300">
                  {t('Estimated time')}
                </dt>
                <dd className="mt-1.5 text-xs font-semibold text-text-100">
                  {t('{{count}} min', { count: entry.estimatedMinutes })}
                </dd>
              </div>
            ) : null}
            <div className="px-4 py-3">
              <dt className="text-xs font-medium uppercase tracking-[0.08em] text-text-300">
                {t('Research area')}
              </dt>
              <dd className="mt-1.5 text-xs font-semibold text-text-100 [overflow-wrap:anywhere]">
                {[entry.domain, ...entry.domainTags].join(' · ')}
              </dd>
            </div>
          </dl>

          {entry.research ? (
            <CaseResearchDetails entry={entry} />
          ) : preview ? (
            <CasePublicPreviewSections entry={entry} preview={preview} />
          ) : null}

          {entry.research ? (
            <section className="mt-8 border-t border-border-300/60 pt-7">
              <h3 className="text-[19px] font-semibold tracking-[-0.02em] text-text-000">
                {t('What this case contains')}
              </h3>
              <div className="mt-4 space-y-3 rounded-2xl border border-border-300/60 bg-bg-100/30 px-5 py-4">
                <p className="text-xs font-medium uppercase tracking-[0.08em] text-text-300">
                  {t('Required resources')}
                </p>
                <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-[12.5px]">
                  <span className="inline-flex items-center gap-1.5 text-text-200">
                    <Wrench className="size-3.5 text-text-300" aria-hidden="true" />
                    {t('Skills')}
                    <span className="text-text-300">· {entry.requiredSkillIds.length}</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-text-200">
                    <Database className="size-3.5 text-text-300" aria-hidden="true" />
                    {t('Connectors')}
                    <span className="text-text-300">· {entry.requiredConnectorIds.length}</span>
                  </span>
                  <span className="text-text-300">
                    {t('{{count}} steps', { count: entry.workflowSteps.length })}
                  </span>
                </div>
                {resourceCount > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {[...entry.requiredSkillIds, ...entry.requiredConnectorIds].map((id) => (
                      <span
                        key={id}
                        className="max-w-full truncate rounded-md border border-border-300/55 bg-bg-000 px-2.5 py-1.5 font-mono text-xs text-text-300"
                        title={id}
                      >
                        {id}
                      </span>
                    ))}
                  </div>
                ) : null}
                <div className="flex flex-wrap items-center gap-1.5 text-xs text-text-300">
                  <span className="mr-0.5">
                    {entry.variables.length > 0
                      ? t('{{count}} editable variables', { count: entry.variables.length })
                      : t('Fixed inputs')}
                  </span>
                  {entry.variables.length > 0
                    ? entry.variables.slice(0, 8).map((variable) => (
                        <span
                          key={variable.id}
                          title={variable.id}
                          className="rounded-md border border-border-300/60 bg-bg-000 px-1.5 py-0.5 text-xs"
                        >
                          {variable.label}
                        </span>
                      ))
                    : null}
                  {entry.variables.length > 8 ? <span>+{entry.variables.length - 8}</span> : null}
                </div>
              </div>
            </section>
          ) : null}

          {entry.verification ? (
            <section className="mt-10 border-t border-border-300/60 pt-8">
              <h3 className="text-[19px] font-semibold tracking-[-0.02em] text-text-000">
                {t('Verification and evidence')}
              </h3>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <div className="rounded-2xl border border-emerald-500/20 bg-emerald-500/[0.035] px-5 py-4">
                  <div className="flex items-start gap-3">
                    <BadgeCheck
                      className="mt-0.5 size-4 shrink-0 text-emerald-700"
                      aria-hidden="true"
                    />
                    <div className="min-w-0">
                      <p className="text-[13px] font-semibold text-emerald-800">
                        {t('Machine execution verification')}
                      </p>
                      <p className="mt-1 text-xs leading-5 text-emerald-800/80">
                        {t('Machine-run check {{date}}', {
                          date: formatVerifiedDate(entry.verification.verifiedAt)
                        })}
                      </p>
                    </div>
                  </div>
                </div>
                <div
                  data-testid="case-independent-review"
                  className="rounded-2xl border border-border-300/70 bg-bg-100/35 px-5 py-4"
                >
                  <div className="flex items-start gap-3">
                    <ShieldCheck
                      className="mt-0.5 size-4 shrink-0 text-text-300"
                      aria-hidden="true"
                    />
                    <div className="min-w-0">
                      <p className="text-[13px] font-semibold text-text-000">
                        {t('Independent scientific review')}
                      </p>
                      <p className="mt-1 text-xs leading-5 text-text-300">
                        {t(
                          'No independent scientific review is recorded for this version. Machine execution passing does not imply independent review.'
                        )}
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </section>
          ) : null}

          {run ? (
            <section className="mt-8 border-t border-border-300/60 pt-7">
              <h3 className="text-[19px] font-semibold tracking-[-0.02em] text-text-000">
                {t('Latest run')}
              </h3>
              <div className="mt-4 rounded-2xl border border-border-300/65 bg-bg-000 px-5 py-4">
                <div className="flex items-center gap-2 text-[12.5px] text-text-100">
                  <span className={cn('size-1.5 rounded-full', runTone(run.status))} />
                  <span className="font-semibold">{t(runLabel(run))}</span>
                  <span className="ml-auto text-text-300">
                    {t('{{count}} steps', { count: run.steps.length })}
                  </span>
                </div>
                {run.message ? (
                  <p className="mt-1.5 text-xs leading-[1.7] text-text-200">{run.message}</p>
                ) : null}
              </div>
            </section>
          ) : null}

          {entry.commerce?.status === 'withdrawn' ? (
            <p
              data-case-withdrawn="true"
              className="mt-8 rounded-xl border border-amber-500/25 bg-amber-500/[0.07] px-4 py-3 text-xs leading-[1.7] text-amber-800"
            >
              {t(
                'Soma operations withdrew this case. Existing files remain readable and exportable, but new imports and runs are blocked.'
              )}
            </p>
          ) : null}
        </article>
      </div>

      <div
        data-testid="case-action-bar"
        className="sticky bottom-0 z-20 mt-10 border-t border-border-300/70 bg-bg-000/92 backdrop-blur-xl dark:border-white/[0.08] dark:bg-bg-000/90"
      >
        <div className="mx-auto w-full max-w-[1280px] px-5 py-3 sm:px-7 lg:px-9">
          {actionError ? (
            <ErrorNotice
              data-testid="case-detail-action-error"
              role="alert"
              className="mb-3"
              description={actionError}
              content={
                actionErrorDetail ? (
                  <DiagnosticDetails detail={actionErrorDetail} copyable />
                ) : undefined
              }
              primaryButton={{
                label: t('Dismiss'),
                onClick: onDismissActionError
              }}
            />
          ) : null}
          {progress ? (
            <div
              data-testid="case-package-progress"
              className="mb-3 rounded-[9px] border border-sky-500/25 bg-sky-500/[0.04] px-3 py-2.5"
              aria-live="polite"
            >
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                <Download className="size-3.5 text-sky-700" aria-hidden="true" />
                <span className="font-medium text-text-000">{t(progressLabel(progress))}</span>
                {percent !== undefined ? (
                  <span className="ml-auto tabular-nums text-text-300">{percent}%</span>
                ) : null}
              </div>
              <div
                role="progressbar"
                aria-label={t(progressLabel(progress))}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={percent}
                className="mt-2 h-1.5 overflow-hidden rounded-full bg-sky-500/15"
              >
                <div
                  className="h-full rounded-full bg-sky-500 transition-[width] duration-300"
                  style={{ width: percent !== undefined ? `${percent}%` : '28%' }}
                />
              </div>
              {progress.totalBytes > 0 ? (
                <p className="mt-1.5 text-xs tabular-nums text-text-300">
                  {formatBytes(progress.downloadedBytes)} / {formatBytes(progress.totalBytes)}
                </p>
              ) : null}
            </div>
          ) : null}
          <div className="flex flex-wrap items-center gap-4">
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-text-000">
                {imported
                  ? updateAvailable
                    ? t('Version {{installed}} is installed; {{next}} is available', {
                        installed: installedVersion,
                        next: entry.version
                      })
                    : t('Installed as a local research project')
                  : t(pricingLabel(entry))}
              </p>
              <p className="mt-0.5 text-xs leading-[1.55] text-text-300">
                {imported
                  ? updateAvailable
                    ? t(
                        'Updating creates a new project and keeps the existing project untouched. Your old project remains runnable.'
                      )
                    : t(
                        'The project is listed with your other research and can be continued at any time.'
                      )
                  : t(
                      'Sign in only when you get the case. Browsing the question, data and evidence never requires an account.'
                    )}
              </p>
            </div>
            <CaseActions
              entry={entry}
              imported={imported}
              access={access}
              busy={busy}
              progress={progress}
              running={running}
              onImport={onImport}
              onClaimFree={onClaimFree}
              onLogin={onLogin}
              onRun={onRun}
              onOpenWorkbench={onOpenWorkbench}
              onOpenProject={onOpenProject}
            />
          </div>
        </div>
      </div>
    </div>
  )
}

const CaseGridSkeleton = ({ label }: { label: string }): React.JSX.Element => (
  <div role="status" aria-label={label} className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
    {Array.from({ length: 6 }, (_, index) => (
      <div
        key={index}
        className="min-h-[236px] overflow-hidden rounded-[10px] border border-border-300/60 bg-bg-000"
      >
        <div className="h-[96px] animate-pulse bg-bg-200/65" />
        <div className="space-y-3 px-3.5 py-3.5">
          <div className="h-3.5 w-4/5 animate-pulse rounded bg-bg-200" />
          <div className="h-2.5 w-full animate-pulse rounded bg-bg-100" />
          <div className="h-2.5 w-3/5 animate-pulse rounded bg-bg-100" />
          <div className="mt-5 h-2.5 w-16 animate-pulse rounded bg-bg-100" />
        </div>
      </div>
    ))}
  </div>
)

const SomaCasesPageBody = (): React.JSX.Element => {
  const { t } = useTranslation()
  const {
    config,
    loading: publicConfigLoading,
    error: publicConfigError,
    refresh: refreshPublicConfig
  } = useSomaPublicConfig()
  // Feature switches are owned by Soma operations. Until a valid public config arrives (or if
  // the service is unavailable), commercial case discovery must stay closed rather than assume
  // an implicit default that operators cannot see.
  const caseStoreEnabled = isSomaCaseStoreEnabled(config)
  const commercialCasesAvailable =
    !publicConfigLoading && publicConfigError === undefined && caseStoreEnabled
  const openProject = useNavigationStore((state) => state.openProject)
  const sessions = useSessionStore((state) => state.sessions)
  const [catalog, setCatalog] = useState<SomaCaseCatalogEntry[]>(
    () => getSomaCaseCatalogSnapshot() ?? []
  )
  const visibleCatalog = useMemo(
    () =>
      commercialCasesAvailable
        ? catalog.filter((entry) => entry.importedProjectId || entry.commerce?.product)
        : catalog.filter((entry) => entry.importedProjectId),
    [catalog, commercialCasesAvailable]
  )
  const [runsByProject, setRunsByProject] = useState<Record<string, SomaCaseRunSnapshot>>({})
  const [loading, setLoading] = useState(() => getSomaCaseCatalogSnapshot() === undefined)
  const [loadError, setLoadError] = useState<string>()
  const [loadErrorDetail, setLoadErrorDetail] = useState<string>()
  const [actionError, setActionError] = useState<string>()
  const [actionErrorDetail, setActionErrorDetail] = useState<string>()
  const [busyKey, setBusyKey] = useState<string>()
  const [accessByKey, setAccessByKey] = useState<Record<string, SomaCommerceCaseAccess>>({})
  const [accessErrorByKey, setAccessErrorByKey] = useState<Record<string, string>>({})
  const [runningKey, setRunningKey] = useState<string>()
  const [packageProgressByKey, setPackageProgressByKey] = useState<
    Record<string, SomaCasePackageProgress>
  >({})

  const clearActionError = useCallback((): void => {
    setActionError(undefined)
    setActionErrorDetail(undefined)
  }, [])

  const showActionError = useCallback((cause: unknown): void => {
    const presented = presentUserFacingError(cause)
    setActionError(presented.message)
    setActionErrorDetail(presented.detail ?? errorDetail(cause))
  }, [])
  const [deepLinkTargetKey, setDeepLinkTargetKey] = useState<string>()
  const [detailsKey, setDetailsKey] = useState<string>()
  const [caseQuery, setCaseQuery] = useState('')
  const [caseScope, setCaseScope] = useState<CaseScope>('all')
  const [caseDomain, setCaseDomain] = useState('all')
  const [workbenchTarget, setWorkbenchTarget] = useState<WorkbenchTarget>()
  const workbenchReplaySession = useMemo(() => {
    if (!workbenchTarget) return undefined
    const sessionId = findMostRecentSessionId(sessions, workbenchTarget.projectId)
    return sessions.find((session) => session.id === sessionId)
  }, [sessions, workbenchTarget])

  useEffect(() => {
    const subscribe = window.api.somaCases?.onPackageProgress
    if (!subscribe) return
    return subscribe((progress) => {
      setPackageProgressByKey((current) => ({
        ...current,
        [`${progress.caseId}@${progress.version}`]: progress
      }))
    })
  }, [])
  const pageRef = useRef<HTMLDivElement>(null)
  const pendingDeepLinks = useSomaCaseDeepLinkStore((state) => state.pending)
  const takeDeepLink = useSomaCaseDeepLinkStore((state) => state.take)
  const { ensureAuthenticated, status: accountStatus } = useSomaAccountGate()
  const accountId = accountStatus?.authenticated ? accountStatus.account?.id : undefined
  const accountIdRef = useRef<string | undefined>(accountId)

  const loadCatalog = useCallback(
    async (force = false): Promise<void> => {
      setLoading(getSomaCaseCatalogSnapshot() === undefined)
      setLoadError(undefined)
      setLoadErrorDetail(undefined)
      try {
        const entries = await loadSomaCaseCatalog({ force })
        setCatalog(entries)
        setLoading(false)
        const entriesToCheck = entries.filter(
          (entry) =>
            commercialCasesAvailable &&
            Boolean(entry.commerce?.product) &&
            entry.commerce?.status !== 'service-unavailable'
        )
        setAccessByKey({})
        setAccessErrorByKey({})
        let nextEntry = 0
        const checkNext = async (): Promise<void> => {
          while (nextEntry < entriesToCheck.length) {
            const entry = entriesToCheck[nextEntry]
            nextEntry += 1
            const key = caseKey(entry)
            try {
              if (!window.api.somaCommerce) {
                setAccessErrorByKey((current) => ({
                  ...current,
                  [key]: t('Case entitlement checks are unavailable in this app build.')
                }))
                continue
              }
              const value = await window.api.somaCommerce.getCaseAccess(entry.id, entry.version)
              setAccessByKey((current) => ({ ...current, [key]: value }))
              setAccessErrorByKey((current) => {
                const next = { ...current }
                delete next[key]
                return next
              })
            } catch (error) {
              setAccessErrorByKey((current) => ({
                ...current,
                [key]: errorMessage(error) || t('Entitlement check failed.')
              }))
            }
          }
        }
        // Keep enough parallelism for normal networks without flooding a cold public route.
        await Promise.all(Array.from({ length: Math.min(2, entriesToCheck.length) }, checkNext))
      } catch (error) {
        setLoadError(errorMessage(error))
        setLoadErrorDetail(errorDetail(error))
      } finally {
        setLoading(false)
      }
    },
    [commercialCasesAvailable, t]
  )

  useEffect(() => {
    void loadCatalog()
  }, [loadCatalog])

  useEffect(() => {
    if (loading || pendingDeepLinks.length === 0) return
    const intent = takeDeepLink()
    if (!intent) return

    // A link is a locator, not proof that a product exists. Only an exact id@version match in the
    // catalog may select a card; an unknown version reports the real catalog miss and leaves the
    // store untouched so no import can be fabricated.
    const match = visibleCatalog.find(
      (entry) => entry.id === intent.caseId && entry.version === intent.version
    )
    if (!match) {
      setDeepLinkTargetKey(undefined)
      setActionError(t('This case or version is not available in the case catalog.'))
      setActionErrorDetail(undefined)
      return
    }

    clearActionError()
    setDeepLinkTargetKey(caseKey(match))
    // A deep link is a navigation intent, not an automatic purchase or import. Open the
    // selected case so the user can inspect it and choose the next action explicitly.
    setDetailsKey(caseKey(match))
    setCaseQuery('')
    setCaseScope('all')
    setCaseDomain('all')
  }, [loading, pendingDeepLinks.length, t, takeDeepLink, visibleCatalog])

  useEffect(() => {
    const imported = catalog.filter(
      (entry): entry is SomaCaseCatalogEntry & { importedProjectId: string } =>
        entry.importedProjectId !== undefined
    )
    if (imported.length === 0) {
      setRunsByProject({})
      return
    }
    let cancelled = false
    void Promise.all(
      imported.map(async ({ importedProjectId }) => {
        try {
          return [
            importedProjectId,
            await window.api.somaCases.getLatestRun(importedProjectId)
          ] as const
        } catch {
          return [importedProjectId, null] as const
        }
      })
    ).then((rows) => {
      if (cancelled) return
      setRunsByProject(
        Object.fromEntries(
          rows.flatMap(([projectId, run]) => (run ? [[projectId, run] as const] : []))
        )
      )
    })
    return () => {
      cancelled = true
    }
  }, [catalog])

  const caseDomains = useMemo(
    () =>
      [...new Set(visibleCatalog.map((entry) => entry.domain))].sort((left, right) =>
        left.localeCompare(right, 'zh-CN')
      ),
    [visibleCatalog]
  )

  const filteredCases = useMemo(() => {
    const query = caseQuery.trim().toLocaleLowerCase()
    return visibleCatalog
      .filter((entry) => {
        if (caseScope === 'imported' && !entry.importedProjectId) return false
        if (caseDomain !== 'all' && entry.domain !== caseDomain) return false
        if (!query) return true
        return [entry.title, entry.summary, entry.domain, ...entry.domainTags]
          .join('\n')
          .toLocaleLowerCase()
          .includes(query)
      })
      .sort((left, right) => left.title.localeCompare(right.title, 'zh-CN'))
  }, [caseDomain, caseQuery, caseScope, visibleCatalog])

  const detailsEntry = useMemo(
    () => (detailsKey ? visibleCatalog.find((entry) => caseKey(entry) === detailsKey) : undefined),
    [detailsKey, visibleCatalog]
  )

  useEffect(() => {
    if (caseDomain !== 'all' && !caseDomains.includes(caseDomain)) setCaseDomain('all')
  }, [caseDomain, caseDomains])

  const importCase = async (entry: SomaCaseCatalogEntry): Promise<void> => {
    setDeepLinkTargetKey(undefined)
    const key = caseKey(entry)
    setBusyKey(key)
    clearActionError()
    setPackageProgressByKey((current) => ({
      ...current,
      [key]: {
        caseId: entry.id,
        version: entry.version,
        phase: 'checking',
        downloadedBytes: 0,
        totalBytes: 0
      }
    }))
    try {
      if (somaCaseRequiresCommerceEntitlement(entry)) {
        const access = await window.api.somaCommerce.getCaseAccess(entry.id, entry.version)
        setAccessByKey((current) => ({ ...current, [key]: access }))
        if (access.access !== 'entitled') {
          setActionError(
            access.message ?? t('This case does not yet have an entitlement that can be imported.')
          )
          setActionErrorDetail(undefined)
          return
        }
      }
      const imported = await window.api.somaCases.importCase({
        caseId: entry.id,
        version: entry.version
      })
      // The import has completed. Do not carry a stale 100% progress bar into the
      // newly opened workbench or back into the detail page.
      setPackageProgressByKey((current) => {
        const next = { ...current }
        delete next[key]
        return next
      })
      await useProjectStore
        .getState()
        .loadProjects()
        .catch(() => undefined)
      await loadCatalog(true)
      setDetailsKey(undefined)
      setWorkbenchTarget({
        entry: {
          ...entry,
          importedProjectId: imported.projectId,
          installedVersion: imported.version
        },
        projectId: imported.projectId
      })
    } catch (error) {
      setPackageProgressByKey((current) => {
        const next = { ...current }
        delete next[key]
        return next
      })
      showActionError(error)
    } finally {
      setBusyKey(undefined)
    }
  }

  const refreshAccess = async (entry: SomaCaseCatalogEntry): Promise<void> => {
    const key = caseKey(entry)
    try {
      const access = await window.api.somaCommerce.getCaseAccess(entry.id, entry.version)
      setAccessByKey((current) => ({ ...current, [key]: access }))
      setAccessErrorByKey((current) => {
        const next = { ...current }
        delete next[key]
        return next
      })
    } catch (error) {
      setAccessErrorByKey((current) => ({ ...current, [key]: errorMessage(error) }))
    }
  }

  const claimFreeCase = async (entry: SomaCaseCatalogEntry): Promise<void> => {
    const key = caseKey(entry)
    setBusyKey(key)
    clearActionError()
    try {
      await window.api.somaCommerce.claimFreeCase(entry.id, entry.version)
      await refreshAccess(entry)
      await importCase(entry)
    } catch (error) {
      showActionError(error)
    } finally {
      setBusyKey(undefined)
    }
  }

  const claimFreeCaseWithAuth = (entry: SomaCaseCatalogEntry): void => {
    const action = (): void => {
      void claimFreeCase(entry)
    }
    if (ensureAuthenticated(action)) action()
  }

  const continueCaseAccessAfterAuth = (entry: SomaCaseCatalogEntry): void => {
    const action = (): void => {
      if (entry.commerce?.product?.accessType === 'paid') void refreshAccess(entry)
      else void claimFreeCase(entry)
    }
    if (ensureAuthenticated(action)) action()
  }

  useEffect(() => {
    if (accountId === accountIdRef.current) return
    accountIdRef.current = accountId

    // Account-scoped UI must disappear before the next catalog request. Never leave the previous
    // account's projects, payment order, entitlement labels or open workbench visible behind the
    // account dialog while the new session is still loading.
    setCatalog([])
    setRunsByProject({})
    setAccessByKey({})
    setAccessErrorByKey({})
    setWorkbenchTarget(undefined)
    setDeepLinkTargetKey(undefined)
    setDetailsKey(undefined)
    setCaseQuery('')
    setCaseScope('all')
    setCaseDomain('all')
    setBusyKey(undefined)
    setRunningKey(undefined)
    setPackageProgressByKey({})
    clearActionError()
    setLoadError(undefined)
    setLoadErrorDetail(undefined)
    setLoading(true)
    if (!publicConfigLoading && caseStoreEnabled) void loadCatalog(true)
  }, [accountId, caseStoreEnabled, loadCatalog, publicConfigLoading])

  const runCase = async (entry: SomaCaseCatalogEntry): Promise<void> => {
    if (!entry.importedProjectId) return
    const key = caseKey(entry)
    setRunningKey(key)
    clearActionError()
    try {
      if (somaCaseRequiresCommerceEntitlement(entry)) {
        const access = await window.api.somaCommerce.getCaseAccess(entry.id, entry.version)
        setAccessByKey((current) => ({ ...current, [key]: access }))
        if (access.access !== 'entitled') {
          setActionError(
            access.message ?? t('This case entitlement is no longer valid, so it cannot run.')
          )
          setActionErrorDetail(undefined)
          return
        }
      }
      const run = await window.api.somaCases.runCase({
        projectId: entry.importedProjectId,
        mode: 'full'
      })
      setRunsByProject((current) => ({ ...current, [entry.importedProjectId!]: run }))
    } catch (error) {
      showActionError(error)
    } finally {
      setRunningKey(undefined)
    }
  }

  const openWorkbench = async (entry: SomaCaseCatalogEntry): Promise<void> => {
    const projectId = entry.importedProjectId
    if (!projectId) return
    const key = caseKey(entry)
    const installedVersion = entry.installedVersion ?? entry.version
    setBusyKey(key)
    clearActionError()
    try {
      // A store card advertises the newest version. An older installed Project must load the
      // exact entry recorded by its import receipt so its workflow and variables stay truthful.
      const installedEntry =
        installedVersion === entry.version
          ? entry
          : await window.api.somaCases.getInstalledCase(projectId)
      setDetailsKey(undefined)
      setDeepLinkTargetKey(undefined)
      setWorkbenchTarget({ entry: installedEntry, projectId })
    } catch (error) {
      showActionError(error)
    } finally {
      setBusyKey(undefined)
    }
  }

  if (workbenchTarget) {
    return (
      <>
        <SomaCaseWorkbench
          entry={workbenchTarget.entry}
          projectId={workbenchTarget.projectId}
          initialRun={runsByProject[workbenchTarget.projectId]}
          onBack={() => {
            setWorkbenchTarget(undefined)
            setDetailsKey(caseKey(workbenchTarget.entry))
          }}
          onOpenProject={() => openProject(workbenchTarget.projectId, 'user')}
          onRunCompleted={(run) =>
            setRunsByProject((current) => ({
              ...current,
              [workbenchTarget.projectId]: run
            }))
          }
          onViewReplay={
            workbenchReplaySession
              ? () => {
                  openSessionReplay(workbenchReplaySession)
                }
              : undefined
          }
        />
      </>
    )
  }

  if (detailsEntry) {
    return (
      <>
        <CaseDetailPage
          entry={detailsEntry}
          run={
            detailsEntry.importedProjectId
              ? runsByProject[detailsEntry.importedProjectId]
              : undefined
          }
          imported={Boolean(detailsEntry.importedProjectId)}
          access={accessByKey[caseKey(detailsEntry)]}
          accessError={accessErrorByKey[caseKey(detailsEntry)]}
          actionError={actionError}
          actionErrorDetail={actionErrorDetail}
          busy={busyKey === caseKey(detailsEntry)}
          progress={packageProgressByKey[caseKey(detailsEntry)]}
          running={runningKey === caseKey(detailsEntry)}
          onImport={() => void importCase(detailsEntry)}
          onClaimFree={() => claimFreeCaseWithAuth(detailsEntry)}
          onLogin={() => continueCaseAccessAfterAuth(detailsEntry)}
          onRun={() => void runCase(detailsEntry)}
          onOpenWorkbench={() => void openWorkbench(detailsEntry)}
          onOpenProject={() => {
            const projectId = detailsEntry.importedProjectId
            if (!projectId) return
            setDetailsKey(undefined)
            setDeepLinkTargetKey(undefined)
            openProject(projectId, 'user')
          }}
          onDismissActionError={clearActionError}
          onClose={() => {
            setDetailsKey(undefined)
            setDeepLinkTargetKey(undefined)
            clearActionError()
          }}
        />
      </>
    )
  }

  return (
    <>
      <div ref={pageRef} className="mx-auto w-full max-w-[1500px] px-5 py-5 sm:px-7 lg:px-8">
        <header className="mb-4 flex min-w-0 items-start gap-3 pb-3">
          <div className="grid size-9 shrink-0 place-items-center rounded-[9px] border border-border-300/75 bg-bg-100 text-text-100">
            <Boxes className="size-[17px]" strokeWidth={1.65} aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h1 className="truncate text-[19px] font-semibold leading-6 tracking-[-0.025em] text-text-000">
              {t('Research case store')}
            </h1>
            <p className="mt-0.5 line-clamp-2 max-w-4xl text-xs leading-5 text-text-300">
              {t(
                'A research case is a complete, reproducible research question — its data sources, analysis steps, evidence and results — not a single prompt, skill or tutorial.'
              )}
            </p>
          </div>
        </header>

        {actionError ? (
          <ErrorNotice
            role="alert"
            className="mt-6"
            description={actionError}
            content={
              actionErrorDetail ? (
                <DiagnosticDetails detail={actionErrorDetail} copyable />
              ) : undefined
            }
            primaryButton={{ label: t('Dismiss'), onClick: clearActionError }}
          />
        ) : null}

        {publicConfigLoading ? (
          <div className="mt-4 flex items-center gap-2 rounded-lg border border-border-300/55 bg-bg-100/35 px-3 py-2 text-xs text-text-300">
            <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />
            {t('Checking case store availability…')}
          </div>
        ) : publicConfigError ? (
          <div className="mt-4 flex flex-wrap items-center gap-2 rounded-lg border border-amber-500/25 bg-amber-500/[0.045] px-3 py-2 text-xs text-text-200">
            <span>{t('Case service and account checks are temporarily unavailable.')}</span>
            <button
              type="button"
              className="font-medium text-text-000 underline underline-offset-2"
              onClick={() => void refreshPublicConfig()}
            >
              {t('Retry')}
            </button>
          </div>
        ) : !caseStoreEnabled ? (
          <div className="mt-4 rounded-lg border border-amber-500/25 bg-amber-500/[0.045] px-3 py-2 text-xs text-text-200">
            {t('The case store has been disabled by Soma operations.')}
          </div>
        ) : null}

        {loading && visibleCatalog.length === 0 ? (
          <div className="mt-5">
            <CaseGridSkeleton label={t('Loading verified research cases...')} />
          </div>
        ) : loadError && visibleCatalog.length === 0 ? (
          <ErrorNotice
            role="alert"
            className="mt-8"
            description={loadError}
            content={
              loadErrorDetail ? <DiagnosticDetails detail={loadErrorDetail} copyable /> : undefined
            }
            primaryButton={{
              label: t('Retry'),
              onClick: () => void loadCatalog(true)
            }}
          />
        ) : visibleCatalog.length === 0 ? (
          <section
            aria-labelledby="soma-cases-empty-title"
            className="mt-8 rounded-xl border border-dashed border-border-300/80 bg-bg-000 px-6 py-8"
          >
            <h2 id="soma-cases-empty-title" className="text-[13px] font-semibold text-text-000">
              {t('The first cases are being verified')}
            </h2>
            <p className="mt-2 max-w-2xl text-xs leading-5 text-text-200">
              {t(
                'Cases only appear here after they can be imported, run with real data, modified, and exported. We do not list drafts or demo content as products.'
              )}
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="mt-4"
              onClick={() => void loadCatalog(true)}
            >
              {t('Retry')}
            </Button>
          </section>
        ) : (
          <>
            <div className="mt-4 flex min-w-0 flex-col gap-2 rounded-[10px] border border-border-300/60 bg-bg-100/35 p-2 lg:flex-row lg:flex-wrap lg:items-center">
              <div className="relative min-w-0 flex-1 lg:max-w-[360px]">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-text-300"
                  aria-hidden="true"
                />
                <Input
                  value={caseQuery}
                  onChange={(event) => {
                    setCaseQuery(event.target.value)
                    setDetailsKey(undefined)
                  }}
                  placeholder={t('Search cases')}
                  className="h-9 rounded-[8px] border-border-300/70 bg-bg-000 pl-9 pr-8 text-xs shadow-none"
                  aria-label={t('Search cases')}
                />
                {caseQuery ? (
                  <button
                    type="button"
                    aria-label={t('Clear search')}
                    onClick={() => setCaseQuery('')}
                    className="absolute right-2 top-1/2 grid size-5 -translate-y-1/2 place-items-center rounded text-text-300 transition-colors hover:bg-bg-200 hover:text-text-100"
                  >
                    <X className="size-3" aria-hidden="true" />
                  </button>
                ) : null}
              </div>

              <div
                role="tablist"
                aria-label={t('All cases')}
                className="inline-flex h-9 max-w-full shrink-0 items-center self-start overflow-x-auto rounded-[8px] border border-border-300/65 bg-bg-100/70 p-0.5 lg:self-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
              >
                {(
                  [
                    { id: 'all', label: t('All cases') },
                    { id: 'imported', label: t('Imported') }
                  ] as const
                ).map((scope) => (
                  <button
                    key={scope.id}
                    type="button"
                    role="tab"
                    aria-selected={caseScope === scope.id}
                    onClick={() => {
                      setCaseScope(scope.id)
                      setDetailsKey(undefined)
                    }}
                    className={cn(
                      'inline-flex h-8 shrink-0 items-center rounded-[6px] px-2.5 text-xs font-medium transition-all duration-150',
                      caseScope === scope.id
                        ? 'bg-bg-000 text-text-000 shadow-[0_1px_3px_rgb(15_23_42/0.1)]'
                        : 'text-text-300 hover:text-text-100'
                    )}
                  >
                    {scope.label}
                  </button>
                ))}
              </div>

              <div className="relative min-w-0 lg:w-[158px]">
                <select
                  value={caseDomain}
                  onChange={(event) => {
                    setCaseDomain(event.target.value)
                    setDetailsKey(undefined)
                  }}
                  aria-label={t('All domains')}
                  className="h-9 w-full appearance-none rounded-[8px] border border-border-300/65 bg-bg-000 pl-3 pr-8 text-xs text-text-100 outline-none transition-colors focus:border-ring focus:ring-3 focus:ring-ring/30"
                >
                  <option value="all">{t('All domains')}</option>
                  {caseDomains.map((domain) => (
                    <option key={domain} value={domain}>
                      {domain}
                    </option>
                  ))}
                </select>
                <ChevronDown
                  className="pointer-events-none absolute right-2.5 top-1/2 size-3.5 -translate-y-1/2 text-text-300"
                  aria-hidden="true"
                />
              </div>

              <span className="text-xs tabular-nums text-text-300 lg:ml-auto">
                {t('{{count}} results', { count: filteredCases.length })}
              </span>
            </div>

            {filteredCases.length > 0 ? (
              <div
                data-testid="soma-case-grid"
                className="mt-4 grid min-w-0 gap-5 md:grid-cols-2 xl:grid-cols-3"
              >
                {filteredCases.map((entry) => {
                  const key = caseKey(entry)
                  const access = accessByKey[key]
                  return (
                    <CaseCard
                      key={key}
                      entry={entry}
                      access={access}
                      highlighted={deepLinkTargetKey === key}
                      onShowDetails={() => setDetailsKey(key)}
                    />
                  )
                })}
              </div>
            ) : (
              <section
                aria-labelledby="soma-cases-filter-empty-title"
                className="mt-4 flex min-h-44 flex-col items-center justify-center rounded-xl border border-dashed border-border-300/75 bg-bg-000 px-6 py-8 text-center"
              >
                <Search className="size-5 text-text-300" strokeWidth={1.5} aria-hidden="true" />
                <h2
                  id="soma-cases-filter-empty-title"
                  className="mt-2.5 text-[12px] font-semibold text-text-100"
                >
                  {t('No cases match these filters')}
                </h2>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="mt-3 h-8 text-xs"
                  onClick={() => {
                    setCaseQuery('')
                    setCaseScope('all')
                    setCaseDomain('all')
                    setDetailsKey(undefined)
                  }}
                >
                  {t('Clear filters')}
                </Button>
              </section>
            )}
          </>
        )}
      </div>
    </>
  )
}

export const SomaCasesPage = (): React.JSX.Element => (
  <SomaPageShell>
    <SomaCasesPageBody />
  </SomaPageShell>
)
