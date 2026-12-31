import type {
  SomaCaseCancelRunRequest,
  SomaCaseCancelRunResult,
  SomaCaseCatalogEntry,
  SomaCaseImportRequest,
  SomaCaseImportResult,
  SomaCasePackageProgress,
  SomaCaseRunRequest,
  SomaCaseRunSnapshot
} from '../soma-cases'
import type {
  SomaCaseExportRequest,
  SomaCaseExportResult,
  SomaCaseOpenArtifactRequest,
  SomaCaseReadArtifactRequest,
  SomaCaseReadArtifactResult,
  SomaCaseReadLogRequest,
  SomaCaseReadLogResult,
  SomaCaseWorkbench
} from '../soma-case-inspection'
import {
  SOMA_CASE_DEEP_LINK_EVENT_CHANNEL,
  SOMA_CASE_DEEP_LINK_READY_CHANNEL,
  type SomaCaseDeepLinkEvent
} from '../soma-case-deep-link'
import { SOMA_CASE_PACKAGE_PROGRESS_CHANNEL } from '../soma-cases'

import {
  callable,
  ELECTRON_EVENT,
  LOCAL,
  type AcpListener,
  type RemoveListener,
  RUNTIME_VALIDATED,
  SEND
} from './definition'

export const somaCaseCatalogContracts = {
  'somaCases.listCatalog': callable<() => Promise<SomaCaseCatalogEntry[]>>()('soma-cases', [
    'soma-cases:list-catalog',
    LOCAL,
    undefined,
    undefined,
    RUNTIME_VALIDATED
  ]),
  'somaCases.importCase': callable<
    (request: SomaCaseImportRequest) => Promise<SomaCaseImportResult>
  >()('soma-cases', ['soma-cases:import', LOCAL, undefined, undefined, RUNTIME_VALIDATED]),
  'somaCases.onPackageProgress': callable<
    (listener: AcpListener<SomaCasePackageProgress>) => RemoveListener
  >()('soma-cases', [SOMA_CASE_PACKAGE_PROGRESS_CHANNEL, ELECTRON_EVENT], {
    optionalMember: true
  }),
  'somaCases.onDeepLink': callable<
    (listener: AcpListener<SomaCaseDeepLinkEvent>) => RemoveListener
  >()('soma-cases', [SOMA_CASE_DEEP_LINK_EVENT_CHANNEL, ELECTRON_EVENT], {
    optionalMember: true
  }),
  'somaCases.reportDeepLinksReady': callable<() => void>()(
    'soma-cases',
    [SOMA_CASE_DEEP_LINK_READY_CHANNEL, SEND],
    { optionalMember: true }
  )
} as const

export const somaCaseRunContracts = {
  'somaCases.cancelRun': callable<
    (request: SomaCaseCancelRunRequest) => Promise<SomaCaseCancelRunResult>
  >()('soma-cases', ['soma-cases:cancel', LOCAL, undefined, undefined, RUNTIME_VALIDATED]),
  'somaCases.runCase': callable<(request: SomaCaseRunRequest) => Promise<SomaCaseRunSnapshot>>()(
    'soma-cases',
    ['soma-cases:run', LOCAL, undefined, undefined, RUNTIME_VALIDATED]
  ),
  'somaCases.getLatestRun': callable<(projectId: string) => Promise<SomaCaseRunSnapshot | null>>()(
    'soma-cases',
    ['soma-cases:get-latest-run', LOCAL, undefined, undefined, RUNTIME_VALIDATED]
  )
} as const

export const somaCaseWorkbenchContracts = {
  'somaCases.getInstalledCase': callable<(projectId: string) => Promise<SomaCaseCatalogEntry>>()(
    'soma-cases',
    ['soma-cases:get-installed-case', LOCAL, undefined, undefined, RUNTIME_VALIDATED]
  ),
  'somaCases.getWorkbench': callable<(projectId: string) => Promise<SomaCaseWorkbench>>()(
    'soma-cases',
    ['soma-cases:get-workbench', LOCAL, undefined, undefined, RUNTIME_VALIDATED]
  ),
  'somaCases.readArtifact': callable<
    (request: SomaCaseReadArtifactRequest) => Promise<SomaCaseReadArtifactResult>
  >()('soma-cases', ['soma-cases:read-artifact', LOCAL, undefined, undefined, RUNTIME_VALIDATED]),
  'somaCases.openArtifact': callable<(request: SomaCaseOpenArtifactRequest) => Promise<void>>()(
    'soma-cases',
    ['soma-cases:open-artifact', LOCAL, undefined, undefined, RUNTIME_VALIDATED]
  ),
  'somaCases.readLog': callable<
    (request: SomaCaseReadLogRequest) => Promise<SomaCaseReadLogResult>
  >()('soma-cases', ['soma-cases:read-log', LOCAL, undefined, undefined, RUNTIME_VALIDATED]),
  'somaCases.exportProject': callable<
    (request: SomaCaseExportRequest) => Promise<SomaCaseExportResult>
  >()('soma-cases', ['soma-cases:export-project', LOCAL, undefined, undefined, RUNTIME_VALIDATED])
} as const
