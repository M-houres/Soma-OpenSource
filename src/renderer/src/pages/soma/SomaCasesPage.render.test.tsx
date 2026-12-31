// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { fireEvent, waitFor } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type * as React from 'react'

import { i18next } from '@/i18n'
import { useNavigationStore } from '@/stores/navigation-store'
import {
  createInitialPreviewWorkbenchState,
  usePreviewWorkbenchStore
} from '@/stores/preview-workbench-store'
import { createInitialProjectState, useProjectStore } from '@/stores/project-store'
import {
  createInitialSessionState,
  useSessionStore,
  type ChatSession
} from '@/stores/session-store'

import type { SomaCaseCatalogEntry, SomaCaseRunSnapshot } from '../../../../shared/soma-cases'
import type {
  SomaCommerceCaseAccess,
  SomaCommerceCaseProduct,
  SomaCommerceStatus
} from '../../../../shared/soma-commerce'
import { SomaAccountGateProvider } from './soma-account-gate'
import { resetSomaCaseCatalogCacheForTests } from './soma-case-catalog-cache'
import { setSomaCaseStoreClientEnabledForTests } from './soma-case-store-gate'
import { useSomaCaseDeepLinkStore } from './soma-case-deep-link-store'

vi.mock('./SomaPageShell', async () => {
  const { SomaPublicConfigProvider } = await import('./soma-public-config')
  return {
    SomaPageShell: ({ children }: { children: React.ReactNode }): React.JSX.Element => (
      <div>
        <SomaPublicConfigProvider>{children}</SomaPublicConfigProvider>
      </div>
    )
  }
})

const { SomaCasesPage } = await import('./SomaCasesPage')

const caseProduct = (
  overrides: Partial<SomaCommerceCaseProduct> = {}
): SomaCommerceCaseProduct => ({
  id: '22222222-2222-4222-8222-222222222222',
  sku: 'CASE-001',
  caseId: 'verified-case-001',
  slug: 'verified-case-001',
  title: '公共数据证据地图',
  summary: 'Verified case',
  description: 'Verified case',
  accessType: 'free',
  priceCents: 0,
  currency: 'CNY',
  version: '1.0.0',
  isActive: true,
  listingStatus: 'published',
  sortOrder: 1,
  ...overrides
})

const catalogEntry = (overrides: Partial<SomaCaseCatalogEntry> = {}): SomaCaseCatalogEntry => ({
  id: 'verified-case-001',
  version: '1.0.0',
  title: '公共数据证据地图',
  summary: '从真实公共数据完成证据整理、执行和验证。',
  domain: '医学研究',
  domainTags: ['循证医学'],
  difficulty: 'intermediate',
  estimatedMinutes: 45,
  pricingEligibility: 'free',
  requiredSkillIds: ['literature-review'],
  requiredConnectorIds: ['pubmed'],
  variables: [],
  workflowSteps: [{ id: 'fetch', needs: [], usesVariables: [] }],
  research: {
    question: '真实公共数据能否支持这条证据链？',
    dataSources: [
      {
        id: 'fixture',
        name: '公开证据数据集',
        provider: '公开数据提供方',
        accession: 'GSE00000',
        version: '2026-10-01',
        access: 'public',
        fileCount: 2,
        totalBytes: 2048
      }
    ],
    protocol: '## 研究方案\n\n先验证数据，再执行分析。',
    resultSummary: '## 结果\n\n证据链已生成。',
    limitations: '- 不能用于临床决策。',
    workflow: [
      {
        id: 'fetch',
        run: 'workflow/fetch.mjs',
        outputs: ['results/evidence.json'],
        successCriteria: ['证据文件存在']
      }
    ],
    deliverables: [
      { label: '研究方案', path: 'research/protocol.md', bytes: 128, kind: 'research' },
      { label: '研究报告', path: 'results/summary.md', bytes: 256, kind: 'result' }
    ],
    exports: ['soma', 'codex']
  },
  detailStatus: 'complete',
  verification: {
    status: 'passed',
    verifiedAt: '2026-10-22T00:00:00.000Z',
    evidencePath: 'evidence/verification.json'
  },
  commerce: { status: 'remote-only', product: caseProduct() },
  ...overrides
})

const passedRun: SomaCaseRunSnapshot = {
  runId: '11111111-1111-4111-8111-111111111111',
  projectId: 'project-1',
  caseId: 'verified-case-001',
  version: '1.0.0',
  status: 'passed',
  startedAt: '2026-10-22T00:00:00.000Z',
  completedAt: '2026-10-22T00:01:00.000Z',
  steps: [
    {
      id: 'fetch',
      status: 'passed',
      outputs: ['results/evidence.json'],
      validation: 'passed'
    }
  ]
}

let listCatalog: ReturnType<typeof vi.fn>
let importCase: ReturnType<typeof vi.fn>
let runCase: ReturnType<typeof vi.fn>
let getLatestRun: ReturnType<typeof vi.fn>
let getInstalledCase: ReturnType<typeof vi.fn>
type TestPackageProgress = {
  caseId: string
  version: string
  phase: 'checking' | 'downloading' | 'verifying' | 'importing' | 'complete'
  downloadedBytes: number
  totalBytes: number
}
let onPackageProgress: ReturnType<typeof vi.fn>
let emitPackageProgress: (progress: TestPackageProgress) => void
let getWorkbench: ReturnType<typeof vi.fn>
let getCaseAccess: ReturnType<typeof vi.fn>
let claimFreeCase: ReturnType<typeof vi.fn>
let createCaseOrder: ReturnType<typeof vi.fn>
let getStatus: ReturnType<typeof vi.fn>
let getPublicConfig: ReturnType<typeof vi.fn>
let getBalanceSummary: ReturnType<typeof vi.fn>
let getMyInviteCode: ReturnType<typeof vi.fn>
let getWallet: ReturnType<typeof vi.fn>
let listCampaigns: ReturnType<typeof vi.fn>
let verifyPhoneCode: ReturnType<typeof vi.fn>

describe('SomaCasesPage', () => {
  let container: HTMLDivElement
  let root: Root

  const openCaseDetails = async (caseKey = 'verified-case-001@1.0.0'): Promise<void> => {
    const trigger = container.querySelector<HTMLButtonElement>(`[data-case-detail="${caseKey}"]`)
    expect(trigger).not.toBeNull()
    await act(async () => trigger?.click())
    await waitFor(() =>
      expect(document.body.querySelector('[data-testid="case-detail-page"]')).not.toBeNull()
    )
  }

  beforeAll(async () => {
    await i18next.changeLanguage('en')
  })

  beforeEach(() => {
    setSomaCaseStoreClientEnabledForTests(true)
    resetSomaCaseCatalogCacheForTests()
    useSomaCaseDeepLinkStore.getState().resetForTests()
    listCatalog = vi.fn().mockResolvedValue([])
    importCase = vi.fn().mockResolvedValue({
      projectId: 'project-1',
      caseId: 'verified-case-001',
      version: '1.0.0',
      title: '公共数据证据地图',
      created: true
    })
    runCase = vi.fn().mockResolvedValue(passedRun)
    getLatestRun = vi.fn().mockResolvedValue(null)
    getInstalledCase = vi.fn().mockResolvedValue(catalogEntry())
    onPackageProgress = vi.fn((listener: (progress: TestPackageProgress) => void) => {
      emitPackageProgress = listener
      return () => undefined
    })
    getWorkbench = vi.fn().mockResolvedValue({
      runs: [passedRun],
      invalidRuns: [],
      artifacts: { skipped: [], files: [] }
    })
    getCaseAccess = vi.fn().mockResolvedValue({
      caseId: 'verified-case-001',
      access: 'entitled'
    } satisfies SomaCommerceCaseAccess)
    claimFreeCase = vi.fn().mockResolvedValue({ claimed: true })
    createCaseOrder = vi.fn()
    getPublicConfig = vi.fn().mockResolvedValue({
      announcement: null,
      customerService: null,
      features: {
        caseStore: true,
        skillMarketplace: true,
        invitations: true,
        campaigns: true,
        notifications: true,
        scheduledTasks: false,
        remoteSkillUpdates: true,
        computerUse: false,
        trial: true
      },
      site: {
        siteName: 'Soma',
        baseUrl: null,
        downloadUrl: null,
        docsUrl: null,
        termsUrl: null,
        privacyUrl: null,
        maintenanceMode: false,
        maintenanceMessage: '',
        allowedPlatforms: ['windows']
      }
    })
    getBalanceSummary = vi.fn()
    getMyInviteCode = vi.fn()
    getWallet = vi.fn().mockResolvedValue({
      account: {
        id: '11111111-1111-4111-8111-111111111111',
        phone: '13800000000',
        status: 'active',
        createdAt: '2026-10-22T00:00:00.000Z',
        balance: 1200,
        balanceUnit: 'SOMA_POINTS'
      },
      packages: [],
      ledger: [],
      orders: [],
      entitlements: [],
      usage: []
    })
    listCampaigns = vi.fn().mockResolvedValue([])
    verifyPhoneCode = vi.fn().mockResolvedValue({
      account: {
        id: '11111111-1111-4111-8111-111111111111',
        phone: '138****8000',
        status: 'active',
        createdAt: '2026-10-22T00:00:00.000Z',
        balance: 1200,
        balanceUnit: 'SOMA_POINTS'
      },
      isNewUser: false,
      trialPointsGranted: 0
    })
    getStatus = vi.fn().mockResolvedValue({
      configured: true,
      reachable: true,
      authenticated: false
    })
    window.api = {
      somaCases: {
        listCatalog,
        importCase,
        runCase,
        getLatestRun,
        getWorkbench,
        getInstalledCase,
        onPackageProgress
      },
      somaCommerce: {
        getCaseAccess,
        claimFreeCase,
        createCaseOrder,
        getStatus,
        getPublicConfig,
        getBalanceSummary,
        getMyInviteCode,
        getWallet,
        listCampaigns,
        verifyPhoneCode,
        listDevices: vi.fn().mockResolvedValue([]),
        getOrder: vi.fn().mockResolvedValue({})
      }
    } as unknown as typeof window.api
    usePreviewWorkbenchStore.setState(createInitialPreviewWorkbenchState())
    useNavigationStore.setState({ view: 'home', activeProjectId: undefined })
  })

  afterEach(async () => {
    await act(async () => root.unmount())
    container.remove()
    await i18next.changeLanguage('en')
    vi.restoreAllMocks()
  })

  it('shows an honest verification state without inventing case cards', async () => {
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)

    await act(async () => root.render(<SomaCasesPage />))
    await act(async () => undefined)

    expect(container.textContent).toContain('Research case store')
    expect(container.textContent).toContain('The first cases are being verified')
    expect(container.textContent).toContain('We do not list drafts or demo content as products.')
    expect(container.querySelectorAll('article')).toHaveLength(0)
  })

  it('can retry an empty verified case catalog', async () => {
    listCatalog.mockResolvedValueOnce([]).mockResolvedValueOnce([catalogEntry()])
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)

    await act(async () => root.render(<SomaCasesPage />))
    await act(async () => undefined)

    const retry = [...container.querySelectorAll<HTMLButtonElement>('button')].find(
      (button) => button.textContent?.trim() === 'Retry'
    )
    expect(retry).toBeTruthy()
    await act(async () => {
      retry!.click()
      await Promise.resolve()
      await Promise.resolve()
    })

    expect(listCatalog).toHaveBeenCalledTimes(2)
    expect(container.textContent).toContain('公共数据证据地图')
  })

  it('renders verified cases and downloads one on demand', async () => {
    listCatalog.mockResolvedValue([catalogEntry()])
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)

    await act(async () => root.render(<SomaCasesPage />))
    await act(async () => undefined)

    expect(container.textContent).toContain('公共数据证据地图')
    expect(container.textContent).toContain('医学研究')
    expect(container.textContent).toContain('Machine-run check')
    expect(
      container.querySelector(
        '[title="Technical execution check only; not independent scientific review."]'
      )
    ).not.toBeNull()

    const detailTrigger = container.querySelector<HTMLButtonElement>(
      '[data-case-detail="verified-case-001@1.0.0"]'
    )
    expect(detailTrigger).toBeTruthy()
    await act(async () => detailTrigger?.click())

    expect(document.body.querySelector('[data-testid="case-detail-page"]')).not.toBeNull()
    expect(document.body.querySelector('[data-testid="case-action-bar"]')).not.toBeNull()
    expect(document.body.textContent).toContain('Free · sign in to claim')
    expect(document.body.querySelector('[role="dialog"]')).toBeNull()
    expect(document.body.querySelector('[aria-modal="true"]')).toBeNull()
    expect(document.body.querySelector('[data-testid="case-detail-page"] aside')).toBeNull()

    expect(document.body.textContent).toContain('Skills')
    expect(document.body.textContent).toContain('literature-review')
    expect(document.body.textContent).toContain('Connectors')
    expect(document.body.textContent).toContain('pubmed')
    expect(document.body.textContent).toContain('1 steps')
    expect(document.body.textContent).toContain('真实公共数据能否支持这条证据链？')
    expect(document.body.textContent).toContain('公开证据数据集')
    expect(document.body.textContent).toContain('GSE00000')
    expect(document.body.textContent).toContain('不能用于临床决策')
    expect(document.body.textContent).toContain('研究方案')
    expect(document.body.textContent).toContain('2 files')

    const importButton = document.body.querySelector<HTMLButtonElement>(
      '[data-case-action="import"]'
    )
    expect(importButton).toBeTruthy()
    await act(async () => importButton!.click())

    expect(importCase).toHaveBeenCalledWith({ caseId: 'verified-case-001', version: '1.0.0' })
  })

  it('filters the visible grid without inventing cases or hiding the real catalog', async () => {
    listCatalog.mockResolvedValue([
      catalogEntry(),
      catalogEntry({
        id: 'imported-case-002',
        title: '临床队列案例',
        domain: '临床研究',
        importedProjectId: 'project-2'
      }),
      catalogEntry({
        id: 'paid-case-003',
        title: '药物靶点案例',
        domain: '药物研发',
        pricingEligibility: 'paid-eligible'
      })
    ])
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)

    await act(async () => root.render(<SomaCasesPage />))
    await act(async () => undefined)

    expect(container.querySelectorAll('[data-case-key]')).toHaveLength(3)
    const importedTab = [...container.querySelectorAll<HTMLElement>('[role="tab"]')].find(
      (tab) => tab.textContent?.trim() === 'Imported'
    )
    await act(async () => importedTab?.click())

    expect(container.querySelectorAll('[data-case-key]')).toHaveLength(1)
    expect(container.textContent).toContain('临床队列案例')

    const domain = container.querySelector<HTMLSelectElement>('select[aria-label="All domains"]')
    await act(async () => {
      if (!domain) return
      domain.value = '医学研究'
      domain.dispatchEvent(new Event('change', { bubbles: true }))
    })

    expect(container.querySelectorAll('[data-case-key]')).toHaveLength(0)
    expect(container.textContent).toContain('No cases match these filters')

    const clear = [...container.querySelectorAll<HTMLButtonElement>('button')].find(
      (button) => button.textContent?.trim() === 'Clear filters'
    )
    await act(async () => clear?.click())
    expect(container.querySelectorAll('[data-case-key]')).toHaveLength(3)
  })

  it('does not expose local-only fixtures as remote case cards', async () => {
    listCatalog.mockResolvedValue([
      catalogEntry({
        id: 'local-only-001',
        title: '本地开发夹具',
        commerce: undefined
      }),
      catalogEntry({
        id: 'imported-local-001',
        title: '已导入的本地案例',
        commerce: undefined,
        importedProjectId: 'project-2'
      })
    ])
    getCaseAccess.mockRejectedValue(new Error('ops must not be called'))
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)

    await act(async () => root.render(<SomaCasesPage />))
    await act(async () => undefined)

    expect(container.querySelectorAll('[data-case-key]')).toHaveLength(1)
    expect(container.textContent).toContain('已导入的本地案例')
    expect(container.textContent).not.toContain('本地开发夹具')
    expect(getCaseAccess).not.toHaveBeenCalled()
  })

  it('shows the latest real run for an imported case', async () => {
    listCatalog.mockResolvedValue([catalogEntry({ importedProjectId: 'project-1' })])
    getLatestRun.mockResolvedValue(passedRun)
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)

    await act(async () => root.render(<SomaCasesPage />))
    await act(async () => undefined)

    await openCaseDetails()
    expect(document.body.textContent).toContain('Last run passed')
    expect(document.body.textContent).toContain('1 steps')
    expect(document.body.textContent).toContain('Open project')
    expect(document.body.textContent).toContain('Run case')
  })

  it('opens Research Replay from a passed case using its recorded project session', async () => {
    listCatalog.mockResolvedValue([catalogEntry({ importedProjectId: 'project-1' })])
    getLatestRun.mockResolvedValue(passedRun)
    useProjectStore.setState({
      ...createInitialProjectState(),
      projects: [
        {
          id: 'project-1',
          name: 'Public-data evidence map',
          description: '',
          agentContext: '',
          isExample: false,
          createdAt: 1,
          updatedAt: 2
        }
      ],
      isLoaded: true
    })
    const session = {
      id: 'case-research-session',
      projectId: 'project-1',
      title: 'Public-data research record',
      cwd: '',
      status: 'idle',
      messages: [],
      createdAt: 1,
      updatedAt: 2
    } satisfies ChatSession
    useSessionStore.setState({
      ...createInitialSessionState(),
      sessions: [session]
    })
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)

    await act(async () => root.render(<SomaCasesPage />))
    await act(async () => undefined)
    await openCaseDetails()
    const workbenchButton = document.body.querySelector<HTMLButtonElement>(
      '[data-case-action="workbench"]'
    )
    expect(workbenchButton).not.toBeNull()
    await act(async () => workbenchButton!.click())
    await waitFor(() =>
      expect(
        document.body.querySelector<HTMLButtonElement>(
          '[data-case-action="view-research-replay"][data-replay-available="true"]'
        )
      ).not.toBeNull()
    )

    const replay = document.body.querySelector<HTMLButtonElement>(
      '[data-case-action="view-research-replay"]'
    )
    await act(async () => replay!.click())

    expect(useNavigationStore.getState().view).toBe('workspace')
    expect(useNavigationStore.getState().activeProjectId).toBe('project-1')
    expect(useSessionStore.getState().selectedSessionId).toBe(session.id)
    expect(usePreviewWorkbenchStore.getState().items).toContainEqual(
      expect.objectContaining({
        toolKind: 'replay',
        replaySourceProjectId: 'project-1',
        replaySourceSessionId: session.id
      })
    )
  })

  it('keeps an installed withdrawn case readable while blocking new runs', async () => {
    listCatalog.mockResolvedValue([
      catalogEntry({
        importedProjectId: 'project-1',
        commerce: { status: 'withdrawn', withdrawalReason: 'suspended' }
      })
    ])
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)

    await act(async () => root.render(<SomaCasesPage />))
    await act(async () => undefined)

    expect(container.querySelector('[data-case-withdrawn="true"]')).not.toBeNull()
    expect(container.textContent).toContain('Soma operations withdrew this case')
    await openCaseDetails()
    const workbench = document.body.querySelector<HTMLButtonElement>(
      '[data-case-action="workbench"]'
    )
    expect(workbench?.disabled).toBe(false)
    const run = document.body.querySelector<HTMLButtonElement>('[data-case-action="run"]')
    expect(run?.disabled).toBe(true)
    expect(
      document.body.querySelector<HTMLButtonElement>('[data-case-action="open"]')?.disabled
    ).toBe(false)
  })

  it('keeps the detail page and shows real package progress while importing', async () => {
    listCatalog.mockResolvedValue([catalogEntry()])
    let resolveImport: ((value: unknown) => void) | undefined
    importCase.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveImport = resolve
        })
    )
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)

    await act(async () => root.render(<SomaCasesPage />))
    await act(async () => undefined)
    await openCaseDetails()

    const importButton = document.body.querySelector<HTMLButtonElement>(
      '[data-case-action="import"]'
    )
    await act(async () => importButton?.click())
    expect(document.body.querySelector('[data-testid="case-detail-page"]')).not.toBeNull()

    await act(async () => {
      emitPackageProgress({
        caseId: 'verified-case-001',
        version: '1.0.0',
        phase: 'downloading',
        downloadedBytes: 512,
        totalBytes: 2048
      })
    })

    expect(document.body.querySelector('[data-testid="case-package-progress"]')).not.toBeNull()
    expect(document.body.textContent).toContain('Downloading the verified case package')
    expect(document.body.textContent).toContain('25%')
    expect(document.body.textContent).toContain('512 B / 2.0 KB')

    await act(async () => {
      resolveImport?.({
        projectId: 'project-1',
        caseId: 'verified-case-001',
        version: '1.0.0',
        title: '公共数据证据地图',
        created: true
      })
      await Promise.resolve()
    })
  })

  it('offers a non-destructive update when an older project is installed', async () => {
    listCatalog.mockResolvedValue([
      catalogEntry({
        version: '2.0.0',
        importedProjectId: 'project-1',
        installedVersion: '1.0.0',
        commerce: { status: 'remote-only', product: caseProduct({ version: '2.0.0' }) }
      })
    ])
    importCase.mockResolvedValue({
      projectId: 'project-2',
      caseId: 'verified-case-001',
      version: '2.0.0',
      title: '公共数据证据地图',
      created: true
    })
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)

    await act(async () => root.render(<SomaCasesPage />))
    await act(async () => undefined)
    await openCaseDetails('verified-case-001@2.0.0')

    expect(document.body.textContent).toContain('Version 2.0.0 is available')
    expect(document.body.textContent).toContain('1.0.0 is installed; 2.0.0 is available')
    const update = document.body.querySelector<HTMLButtonElement>('[data-case-action="update"]')
    expect(update).not.toBeNull()
    expect(update?.disabled).toBe(false)
    expect(document.body.querySelector('[data-case-action="version-mismatch"]')).toBeNull()

    await act(async () => update?.click())
    expect(importCase).toHaveBeenCalledWith({ caseId: 'verified-case-001', version: '2.0.0' })
  })

  it('loads the exact installed version when opening an older project workbench', async () => {
    listCatalog.mockResolvedValue([
      catalogEntry({
        version: '2.0.0',
        importedProjectId: 'project-1',
        installedVersion: '1.0.0',
        commerce: { status: 'remote-only', product: caseProduct({ version: '2.0.0' }) }
      })
    ])
    getInstalledCase.mockResolvedValue(catalogEntry({ version: '1.0.0' }))
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)

    await act(async () => root.render(<SomaCasesPage />))
    await act(async () => undefined)
    await openCaseDetails('verified-case-001@2.0.0')

    const workbench = document.body.querySelector<HTMLButtonElement>(
      '[data-case-action="workbench"]'
    )
    expect(workbench).not.toBeNull()
    await act(async () => workbench?.click())

    await waitFor(() => expect(getInstalledCase).toHaveBeenCalledWith('project-1'))
    await waitFor(() =>
      expect(document.body.querySelector('[data-testid="case-workbench"]')).not.toBeNull()
    )
    expect(document.body.textContent).toContain('1.0.0')
    expect(document.body.textContent).not.toContain('2.0.0')
  })

  it('claims and downloads a free case in one user action', async () => {
    listCatalog.mockResolvedValue([catalogEntry()])
    getCaseAccess
      .mockResolvedValueOnce({
        caseId: 'verified-case-001',
        access: 'claimable-free',
        product: caseProduct(),
        message: '该案例可免费领取。'
      } satisfies SomaCommerceCaseAccess)
      .mockResolvedValue({
        caseId: 'verified-case-001',
        access: 'entitled',
        product: caseProduct()
      } satisfies SomaCommerceCaseAccess)
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)

    await act(async () => root.render(<SomaCasesPage />))
    await act(async () => undefined)

    await openCaseDetails()
    expect(document.body.textContent).toContain('Open case')
    expect(document.body.querySelector('[data-case-action="import"]')).toBeNull()
    const claim = document.body.querySelector<HTMLButtonElement>('[data-case-action="claim-free"]')
    await act(async () => claim?.click())

    expect(claimFreeCase).toHaveBeenCalledWith('verified-case-001', '1.0.0')
    await waitFor(() =>
      expect(importCase).toHaveBeenCalledWith({ caseId: 'verified-case-001', version: '1.0.0' })
    )
  })

  it('keeps a failed free-case claim visible on the detail page and allows retry', async () => {
    listCatalog.mockResolvedValue([catalogEntry()])
    getCaseAccess.mockResolvedValue({
      caseId: 'verified-case-001',
      access: 'claimable-free',
      product: caseProduct()
    } satisfies SomaCommerceCaseAccess)
    claimFreeCase
      .mockRejectedValueOnce(new Error('案例包下载失败，请重试。'))
      .mockResolvedValueOnce({ claimed: true })
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)

    await act(async () => root.render(<SomaCasesPage />))
    await act(async () => undefined)

    await openCaseDetails()
    const claim = document.body.querySelector<HTMLButtonElement>('[data-case-action="claim-free"]')
    await act(async () => claim?.click())

    const detailError = await waitFor(() => {
      const notice = document.body.querySelector<HTMLElement>(
        '[data-testid="case-detail-action-error"]'
      )
      expect(notice).not.toBeNull()
      return notice!
    })
    expect(detailError.textContent).toContain('案例包下载失败，请重试。')
    expect(document.body.querySelector('[data-testid="case-detail-page"]')).not.toBeNull()
    expect(importCase).not.toHaveBeenCalled()

    const retry = document.body.querySelector<HTMLButtonElement>('[data-case-action="claim-free"]')
    expect(retry?.disabled).toBe(false)
    await act(async () => retry?.click())
    await waitFor(() => expect(claimFreeCase).toHaveBeenCalledTimes(2))
    await waitFor(() =>
      expect(importCase).toHaveBeenCalledWith({ caseId: 'verified-case-001', version: '1.0.0' })
    )
  })

  it('localizes case status and entitlement actions without English fallbacks', async () => {
    await i18next.changeLanguage('zh-Hans')
    listCatalog.mockResolvedValue([catalogEntry()])
    getCaseAccess.mockResolvedValue({
      caseId: 'verified-case-001',
      access: 'claimable-free',
      product: caseProduct()
    } satisfies SomaCommerceCaseAccess)
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)

    await act(async () => root.render(<SomaCasesPage />))
    await act(async () => undefined)

    await openCaseDetails()
    expect(document.body.textContent).toContain('进阶')
    expect(document.body.textContent).toContain('免费')
    expect(document.body.textContent).toContain('打开案例')
    expect(document.body.textContent).not.toContain('Intermediate')
    expect(document.body.textContent).not.toContain('Claim for free')
    expect(document.body.textContent).not.toContain('Get case')
  })

  it('offers an explicit login action instead of pretending a signed-out case is unconfigured', async () => {
    listCatalog.mockResolvedValue([catalogEntry()])
    getCaseAccess.mockResolvedValue({
      caseId: 'verified-case-001',
      access: 'login-required',
      product: caseProduct(),
      message: '请先登录 Soma 账号，再领取或购买案例。'
    } satisfies SomaCommerceCaseAccess)
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)

    await act(async () =>
      root.render(
        <SomaAccountGateProvider
          phase="signed-out"
          status={{ configured: true, reachable: true, authenticated: false }}
          refresh={async () => undefined}
        >
          <SomaCasesPage />
        </SomaAccountGateProvider>
      )
    )
    await act(async () => undefined)

    await openCaseDetails()
    expect(document.body.textContent).toContain('Sign in to open this case')
    expect(document.body.textContent).not.toContain('Waiting for entitlement check')
    const login = document.body.querySelector<HTMLButtonElement>('[data-case-action="login"]')
    await act(async () => login?.click())

    await waitFor(() =>
      expect(document.body.querySelector('[data-testid="soma-login-dialog"]')).not.toBeNull()
    )
    expect(document.body.textContent).toContain('Send code')
  })

  it('resumes the case claim after the sign-in modal authenticates the user', async () => {
    listCatalog.mockResolvedValue([catalogEntry()])
    getCaseAccess
      .mockResolvedValueOnce({
        caseId: 'verified-case-001',
        access: 'login-required',
        product: caseProduct(),
        message: '请先登录 Soma 账号。'
      } satisfies SomaCommerceCaseAccess)
      .mockResolvedValue({
        caseId: 'verified-case-001',
        access: 'entitled',
        product: caseProduct()
      } satisfies SomaCommerceCaseAccess)
    claimFreeCase.mockResolvedValue({
      caseId: 'verified-case-001',
      version: '1.0.0',
      claimed: true
    })

    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)

    await act(async () =>
      root.render(
        <SomaAccountGateProvider
          phase="signed-out"
          status={{ configured: true, reachable: true, authenticated: false }}
          refresh={async () => undefined}
        >
          <SomaCasesPage />
        </SomaAccountGateProvider>
      )
    )
    await act(async () => undefined)
    await openCaseDetails()

    const login = document.body.querySelector<HTMLButtonElement>('[data-case-action="login"]')
    await act(async () => login?.click())
    await waitFor(() =>
      expect(document.body.querySelector('[data-testid="soma-login-phone"]')).not.toBeNull()
    )

    const phone = document.body.querySelector<HTMLInputElement>('[data-testid="soma-login-phone"]')
    const code = document.body.querySelector<HTMLInputElement>('[data-testid="soma-login-code"]')
    const terms = document.body.querySelector<HTMLInputElement>('[data-testid="soma-login-terms"]')
    expect(phone).not.toBeNull()
    expect(code).not.toBeNull()
    expect(terms).not.toBeNull()
    await act(async () => {
      fireEvent.change(phone!, { target: { value: '13800138000' } })
      fireEvent.change(code!, { target: { value: '123456' } })
      fireEvent.click(terms!)
    })

    const submit = document.body.querySelector<HTMLButtonElement>(
      '[data-testid="soma-login-submit"]'
    )
    await act(async () => submit?.click())

    await waitFor(() => expect(claimFreeCase).toHaveBeenCalledWith('verified-case-001', '1.0.0'))
  })

  it('does not sell legacy paid cases in the free launch client', async () => {
    listCatalog.mockResolvedValue([catalogEntry({ pricingEligibility: 'paid-eligible' })])
    getCaseAccess.mockResolvedValue({
      caseId: 'verified-case-001',
      access: 'purchase-required',
      product: caseProduct({ accessType: 'paid', priceCents: 9900 })
    } satisfies SomaCommerceCaseAccess)
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)

    await act(async () => root.render(<SomaCasesPage />))
    await act(async () => undefined)
    await openCaseDetails()

    expect(document.body.textContent).toContain('Case is temporarily unavailable')
    expect(document.body.querySelector('[data-case-action="purchase"]')).toBeNull()
    expect(document.body.querySelector('[data-case-action="import"]')).toBeNull()
    expect(createCaseOrder).not.toHaveBeenCalled()
  })

  it('closes account-scoped case detail when the signed-in account changes', async () => {
    const authenticated: SomaCommerceStatus = {
      configured: true,
      reachable: true,
      authenticated: true,
      account: {
        id: '11111111-1111-4111-8111-111111111111',
        phone: '13800000000',
        status: 'active',
        createdAt: '2026-10-22T00:00:00.000Z',
        balance: 1200,
        balanceUnit: 'SOMA_POINTS'
      }
    }
    const signedOut: SomaCommerceStatus = {
      configured: true,
      reachable: true,
      authenticated: false
    }
    listCatalog.mockResolvedValue([catalogEntry()])
    getCaseAccess.mockResolvedValue({
      caseId: 'verified-case-001',
      access: 'login-required',
      product: caseProduct(),
      message: '请先登录 Soma 账号。'
    } satisfies SomaCommerceCaseAccess)
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)

    const renderWithGate = async (status: SomaCommerceStatus): Promise<void> => {
      await act(async () =>
        root.render(
          <SomaAccountGateProvider
            phase={status.authenticated ? 'authenticated' : 'signed-out'}
            status={status}
            refresh={async () => undefined}
          >
            <SomaCasesPage />
          </SomaAccountGateProvider>
        )
      )
    }

    await renderWithGate(authenticated)
    await act(async () => undefined)
    await openCaseDetails()
    expect(container.textContent).toContain('公共数据证据地图')
    expect(document.body.querySelector('[data-testid="case-detail-page"]')).not.toBeNull()

    await renderWithGate(signedOut)

    await waitFor(() =>
      expect(document.body.querySelector('[data-testid="case-detail-page"]')).toBeNull()
    )
  })

  it('keeps a public case detail mounted while the sign-in modal opens', async () => {
    listCatalog.mockResolvedValue([catalogEntry()])
    getCaseAccess.mockResolvedValue({
      caseId: 'verified-case-001',
      access: 'login-required',
      product: caseProduct(),
      message: '请先登录 Soma 账号。'
    } satisfies SomaCommerceCaseAccess)

    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)

    await act(async () =>
      root.render(
        <SomaAccountGateProvider
          phase="signed-out"
          status={{ configured: true, reachable: true, authenticated: false }}
          refresh={async () => undefined}
        >
          <SomaCasesPage />
        </SomaAccountGateProvider>
      )
    )
    await act(async () => undefined)
    await openCaseDetails()

    const login = document.body.querySelector<HTMLButtonElement>('[data-case-action="login"]')
    expect(login).not.toBeNull()
    await act(async () => login?.click())

    await waitFor(() =>
      expect(document.body.querySelector('[data-testid="soma-login-dialog"]')).not.toBeNull()
    )
    expect(document.body.querySelector('[data-testid="case-detail-page"]')).not.toBeNull()

    const closeLogin = document.body.querySelector<HTMLButtonElement>(
      '[data-testid="soma-login-dialog"] button[aria-label="Close"]'
    )
    expect(closeLogin).not.toBeNull()
    await act(async () => closeLogin?.click())
    await waitFor(() =>
      expect(document.body.querySelector('[data-testid="soma-login-dialog"]')).toBeNull()
    )
    expect(document.body.querySelector('[data-testid="case-detail-page"]')).not.toBeNull()
  })

  it('keeps downloaded cases usable but hides remote-only cases when public configuration is unreachable', async () => {
    getPublicConfig.mockRejectedValue(new Error('operations service unreachable'))
    listCatalog.mockResolvedValue([
      catalogEntry({ id: 'remote-only-001', title: '远程案例' }),
      catalogEntry({
        id: 'imported-case-001',
        title: '已下载案例',
        importedProjectId: 'project-1'
      })
    ])
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)

    await act(async () => root.render(<SomaCasesPage />))
    await act(async () => undefined)

    expect(container.textContent).toContain(
      'Case service and account checks are temporarily unavailable.'
    )
    expect(container.textContent).not.toContain('operations service unreachable')
    expect(container.textContent).not.toContain(
      'The case store has been disabled by Soma operations.'
    )
    expect(listCatalog).toHaveBeenCalledTimes(1)
    expect(container.textContent).toContain('已下载案例')
    expect(container.textContent).not.toContain('远程案例')
    expect(container.querySelectorAll('[data-case-key]')).toHaveLength(1)
    expect(getCaseAccess).not.toHaveBeenCalled()

    await openCaseDetails('imported-case-001@1.0.0')
    expect(document.body.querySelector('[data-case-action="open"]')).not.toBeNull()
    expect(document.body.querySelector('[data-case-action="service-unavailable"]')).toBeNull()
  })

  it('hides remote-only cases but keeps downloaded cases when operations disables the store', async () => {
    getPublicConfig.mockResolvedValue({
      announcement: null,
      customerService: null,
      features: {
        caseStore: false,
        skillMarketplace: true,
        invitations: true,
        campaigns: true,
        notifications: true,
        scheduledTasks: false,
        remoteSkillUpdates: true,
        computerUse: false,
        trial: true
      },
      site: {
        siteName: 'Soma',
        baseUrl: null,
        downloadUrl: null,
        docsUrl: null,
        termsUrl: null,
        privacyUrl: null,
        maintenanceMode: false,
        maintenanceMessage: '',
        allowedPlatforms: ['windows']
      }
    })
    listCatalog.mockResolvedValue([
      catalogEntry({
        id: 'imported-case-001',
        title: '已下载案例',
        importedProjectId: 'project-1'
      }),
      catalogEntry({ id: 'remote-case-002', title: '远程商品案例' })
    ])
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)

    await act(async () => root.render(<SomaCasesPage />))
    await act(async () => undefined)

    expect(container.textContent).toContain('The case store has been disabled by Soma operations.')
    expect(container.textContent).toContain('已下载案例')
    expect(container.textContent).not.toContain('远程商品案例')
    expect(container.querySelectorAll('[data-case-key]')).toHaveLength(1)
    expect(getCaseAccess).not.toHaveBeenCalled()
  })

  it('offers a verified remote import for an entitled store product', async () => {
    listCatalog.mockResolvedValue([
      catalogEntry({
        difficulty: undefined,
        estimatedMinutes: undefined,
        verification: undefined,
        detailStatus: 'store-summary',
        requiredSkillIds: [],
        requiredConnectorIds: [],
        commerce: { status: 'remote-only', product: caseProduct() }
      })
    ])
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)

    await act(async () => root.render(<SomaCasesPage />))
    await act(async () => undefined)

    expect(container.textContent).toContain('Free')
    expect(container.textContent).not.toContain('Inputs are verified after download')
    expect(getCaseAccess).toHaveBeenCalledWith('verified-case-001', '1.0.0')
    await openCaseDetails()
    const importButton = document.body.querySelector<HTMLButtonElement>(
      '[data-case-action="import"]'
    )
    expect(importButton).not.toBeNull()

    await act(async () => importButton?.click())
    expect(importCase).toHaveBeenCalledWith({ caseId: 'verified-case-001', version: '1.0.0' })
  })

  it('locates an exact catalog match from a deep link without importing it automatically', async () => {
    listCatalog.mockResolvedValue([catalogEntry()])
    useSomaCaseDeepLinkStore.getState().enqueue({
      caseId: 'verified-case-001',
      version: '1.0.0',
      url: 'soma://case/verified-case-001?version=1.0.0'
    })
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)

    await act(async () => root.render(<SomaCasesPage />))
    await act(async () => undefined)

    const detail = document.body.querySelector<HTMLElement>('[data-testid="case-detail-page"]')
    const importButton = detail?.querySelector<HTMLButtonElement>('[data-case-action="import"]')

    expect(detail).not.toBeNull()
    expect(importButton).toBeTruthy()
    expect(detail?.querySelector('h1')?.textContent).toContain('公共数据证据地图')
    expect(importCase).not.toHaveBeenCalled()
  })

  it('reports a catalog miss for an unknown deep-link version without inventing a card', async () => {
    listCatalog.mockResolvedValue([catalogEntry()])
    useSomaCaseDeepLinkStore.getState().enqueue({
      caseId: 'verified-case-001',
      version: '9.9.9',
      url: 'soma://case/verified-case-001?version=9.9.9'
    })
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)

    await act(async () => root.render(<SomaCasesPage />))
    await act(async () => undefined)

    expect(container.textContent).toContain(
      'This case or version is not available in the case catalog.'
    )
    expect(container.querySelectorAll('article')).toHaveLength(1)
    expect(container.querySelector('[data-case-key="verified-case-001@9.9.9"]')).toBeNull()
    expect(importCase).not.toHaveBeenCalled()
  })
})
