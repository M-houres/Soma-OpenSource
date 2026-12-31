import {
  somaCaseExportContract,
  somaCaseCancelRunContract,
  somaCaseCatalogListContract,
  somaCaseImportContract,
  somaCaseInstalledCaseContract,
  somaCaseLatestRunContract,
  somaCaseOpenArtifactContract,
  somaCaseReadArtifactContract,
  somaCaseReadLogContract,
  somaCaseWorkbenchContract,
  somaCaseRunContract
} from '../../shared/soma-case-application-command-contracts'
import type {
  SomaCaseCatalogEntry,
  SomaCaseCancelRunRequest,
  SomaCaseCancelRunResult,
  SomaCaseImportRequest,
  SomaCaseImportResult,
  SomaCaseRunRequest,
  SomaCaseRunSnapshot
} from '../../shared/soma-cases'
import { somaCaseRequiresCommerceEntitlement } from '../../shared/soma-cases'
import type {
  SomaCaseExportRequest,
  SomaCaseExportResult,
  SomaCaseReadArtifactRequest,
  SomaCaseReadArtifactResult,
  SomaCaseResourceCheck,
  SomaCaseReadLogRequest,
  SomaCaseReadLogResult,
  SomaCaseWorkbench
} from '../../shared/soma-case-inspection'
import type { SomaCaseInspectionIssue } from '../../shared/soma-case-inspection'
import type { Project } from '../../shared/projects'
import {
  defineApplicationCommand,
  defineApplicationCommandGroup,
  type ApplicationCommandInstallation,
  type ApplicationCommandRegistrar
} from '../application-command-router'

import type { SomaCaseStoreCatalog } from './case-store-catalog'
import type { SomaCaseRunner } from './case-runner'
import type { SomaCaseInspection } from './case-inspection'
import type { SomaCaseExporter } from './case-export'
import type { SomaCommerceService } from '../soma-commerce/service'

export type SomaCaseApplicationCommandDependencies = Readonly<{
  catalog: Pick<
    SomaCaseStoreCatalog,
    | 'authorizeCaseAccess'
    | 'findImportedProjectCase'
    | 'getImportedProjectReceipt'
    | 'importCase'
    | 'list'
  >
  commerce: Pick<SomaCommerceService, 'getCurrentAccountId' | 'getCaseAccess'>
  exporter: Pick<SomaCaseExporter, 'exportProject'>
  inspection: Pick<
    SomaCaseInspection,
    | 'getRun'
    | 'listArtifacts'
    | 'listRuns'
    | 'readArtifact'
    | 'readLog'
    | 'resolveArtifactForSystemOpen'
  >
  openPath: (path: string) => Promise<string>
  inspectResources: (projectId: string) => Promise<SomaCaseResourceCheck>
  runner: Pick<SomaCaseRunner, 'cancel' | 'latest' | 'run'>
  onProjectCreated: (project: Project) => void
}>

const commands = Object.freeze({
  listCatalog: defineApplicationCommand<
    'soma-cases:list-catalog',
    readonly [],
    SomaCaseCatalogEntry[]
  >('soma-cases:list-catalog', somaCaseCatalogListContract),
  importCase: defineApplicationCommand<
    'soma-cases:import',
    readonly [SomaCaseImportRequest],
    SomaCaseImportResult
  >('soma-cases:import', somaCaseImportContract),
  runCase: defineApplicationCommand<
    'soma-cases:run',
    readonly [SomaCaseRunRequest],
    SomaCaseRunSnapshot
  >('soma-cases:run', somaCaseRunContract),
  cancelRun: defineApplicationCommand<
    'soma-cases:cancel',
    readonly [SomaCaseCancelRunRequest],
    SomaCaseCancelRunResult
  >('soma-cases:cancel', somaCaseCancelRunContract),
  getLatestRun: defineApplicationCommand<
    'soma-cases:get-latest-run',
    readonly [string],
    SomaCaseRunSnapshot | null
  >('soma-cases:get-latest-run', somaCaseLatestRunContract),
  getWorkbench: defineApplicationCommand<
    'soma-cases:get-workbench',
    readonly [string],
    SomaCaseWorkbench
  >('soma-cases:get-workbench', somaCaseWorkbenchContract),
  getInstalledCase: defineApplicationCommand<
    'soma-cases:get-installed-case',
    readonly [string],
    SomaCaseCatalogEntry
  >('soma-cases:get-installed-case', somaCaseInstalledCaseContract),
  readArtifact: defineApplicationCommand<
    'soma-cases:read-artifact',
    readonly [SomaCaseReadArtifactRequest],
    SomaCaseReadArtifactResult
  >('soma-cases:read-artifact', somaCaseReadArtifactContract),
  openArtifact: defineApplicationCommand<
    'soma-cases:open-artifact',
    readonly [SomaCaseReadArtifactRequest],
    void
  >('soma-cases:open-artifact', somaCaseOpenArtifactContract),
  readLog: defineApplicationCommand<
    'soma-cases:read-log',
    readonly [SomaCaseReadLogRequest],
    SomaCaseReadLogResult
  >('soma-cases:read-log', somaCaseReadLogContract),
  exportProject: defineApplicationCommand<
    'soma-cases:export-project',
    readonly [SomaCaseExportRequest],
    SomaCaseExportResult
  >('soma-cases:export-project', somaCaseExportContract)
})

export const somaCaseApplicationCommandGroup = defineApplicationCommandGroup('soma-cases', [
  commands.listCatalog,
  commands.importCase,
  commands.runCase,
  commands.cancelRun,
  commands.getLatestRun,
  commands.getWorkbench,
  commands.getInstalledCase,
  commands.readArtifact,
  commands.openArtifact,
  commands.readLog,
  commands.exportProject
] as const)

export const registerSomaCaseApplicationCommands = (
  registrar: ApplicationCommandRegistrar,
  dependencies: SomaCaseApplicationCommandDependencies
): ApplicationCommandInstallation => {
  const issueMessage = (issues: readonly { message: string }[]): string =>
    issues.map((issue) => issue.message).join(' ')
  const normalizeIssues = (
    issues: readonly { code: string; message: string; path: string }[]
  ): SomaCaseInspectionIssue[] =>
    issues.map((issue) => ({
      code: issue.code as SomaCaseInspectionIssue['code'],
      message: issue.message,
      path: issue.path
    }))

  const importedCaseForProject = async (projectId: string): Promise<SomaCaseCatalogEntry> => {
    const entry = await dependencies.catalog.findImportedProjectCase(projectId)
    if (entry.importedProjectId !== projectId) {
      throw new Error('该项目不是目录中的科研案例，不能启动案例运行。')
    }
    return entry
  }

  const assertImportedCaseAccess = async (projectId: string): Promise<SomaCaseCatalogEntry> => {
    const entry = await importedCaseForProject(projectId)
    const receipt = await dependencies.catalog.getImportedProjectReceipt(projectId)
    if (!receipt) {
      throw new Error('该案例项目缺少导入回执，无法确认项目归属。')
    }
    if (receipt.entitlementAccountId) {
      const currentAccountId = await dependencies.commerce.getCurrentAccountId()
      if (!currentAccountId || currentAccountId !== receipt.entitlementAccountId) {
        throw new Error(
          '该付费案例项目属于另一个 Soma 账号。请登录购买该案例的账号后再查看或导出。'
        )
      }
    } else if (somaCaseRequiresCommerceEntitlement(entry)) {
      const currentAccountId = await dependencies.commerce.getCurrentAccountId()
      if (!currentAccountId) {
        throw new Error('该付费案例项目需要登录购买该案例的 Soma 账号后才能查看或导出。')
      }
      const access = await dependencies.commerce.getCaseAccess(entry.id, entry.version)
      if (access.access !== 'entitled') {
        throw new Error(
          access.message ?? '当前 Soma 账号没有该付费案例的有效权益，无法查看或导出。'
        )
      }
    }
    return entry
  }

  const scope = registrar.createScope()
  scope.registerGroup(somaCaseApplicationCommandGroup, {
    'soma-cases:list-catalog': () => dependencies.catalog.list(),
    'soma-cases:import': async ({ args }) => {
      const entry = (await dependencies.catalog.list()).find(
        (candidate) => candidate.id === args[0].caseId && candidate.version === args[0].version
      )
      if (!entry) {
        throw new Error('该案例或版本不在当前科研案例目录中，不能导入。')
      }
      await dependencies.catalog.authorizeCaseAccess(entry)
      const { project, output } = await dependencies.catalog.importCase(args[0])
      if (output.created) dependencies.onProjectCreated(project)
      return output
    },
    'soma-cases:run': async ({ args }) => {
      const entry = await assertImportedCaseAccess(args[0].projectId)
      await dependencies.catalog.authorizeCaseAccess(entry)
      return dependencies.runner.run(args[0].projectId, {
        mode: args[0].mode,
        variables: args[0].variables,
        approvedStepIds: args[0].approvedStepIds
      })
    },
    'soma-cases:cancel': async ({ args }) => {
      await assertImportedCaseAccess(args[0].projectId)
      return dependencies.runner.cancel(args[0].projectId, args[0].runId)
    },
    'soma-cases:get-latest-run': async ({ args }) => {
      await assertImportedCaseAccess(args[0])
      return dependencies.runner.latest(args[0])
    },
    'soma-cases:get-workbench': async ({ args }) => {
      const [projectId] = args
      await assertImportedCaseAccess(projectId)
      const [runs, artifacts, resourceCheck] = await Promise.all([
        dependencies.inspection.listRuns(projectId),
        dependencies.inspection.listArtifacts(projectId),
        dependencies.inspectResources(projectId)
      ])
      if (!runs.ok) throw new Error(issueMessage(runs.issues))
      if (!artifacts.ok) throw new Error(issueMessage(artifacts.issues))
      return {
        artifacts: {
          files: artifacts.value.files.map((file) => ({ ...file })),
          skipped: artifacts.value.skipped.map((entry) => ({ ...entry }))
        },
        invalidRuns: normalizeIssues(runs.value.invalidRuns),
        resourceCheck,
        runs: runs.value.runs.map((run) => ({
          ...run,
          steps: run.steps.map((step) => ({ ...step, outputs: [...step.outputs] }))
        }))
      }
    },
    'soma-cases:get-installed-case': async ({ args }) => assertImportedCaseAccess(args[0]),
    'soma-cases:read-artifact': async ({ args }) => {
      const [{ projectId, projectPath }] = args
      await assertImportedCaseAccess(projectId)
      const result = await dependencies.inspection.readArtifact(projectId, projectPath)
      return result.ok
        ? { ok: true, value: { ...result.value } }
        : { ok: false, issues: normalizeIssues(result.issues) }
    },
    'soma-cases:open-artifact': async ({ args }) => {
      const [{ projectId, projectPath }] = args
      await assertImportedCaseAccess(projectId)
      const target = await dependencies.inspection.resolveArtifactForSystemOpen(
        projectId,
        projectPath
      )
      const error = await dependencies.openPath(target.absolutePath)
      if (error) throw new Error(error)
    },
    'soma-cases:read-log': async ({ args }) => {
      const [{ projectId, runId, stepId, stream }] = args
      await assertImportedCaseAccess(projectId)
      const result = await dependencies.inspection.readLog(projectId, runId, stepId, stream)
      return result.ok
        ? { ok: true, value: { ...result.value } }
        : { ok: false, issues: normalizeIssues(result.issues) }
    },
    'soma-cases:export-project': async ({ args }) => {
      const [{ projectId, targetDirectory, runId }] = args
      await assertImportedCaseAccess(projectId)
      const result = await dependencies.exporter.exportProject(projectId, targetDirectory, {
        ...(runId ? { runId } : {})
      })
      if (!result.ok) return { ok: false, issues: normalizeIssues(result.issues) }
      return {
        ok: true,
        value: {
          exportDirectory: result.value.exportDirectory,
          exportDirectoryName: result.value.exportDirectoryName,
          fileCount: result.value.files.length,
          manifestPath: result.value.manifestPath
        }
      }
    }
  })
  return scope.complete()
}
