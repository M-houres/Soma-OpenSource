// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { waitFor } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import { i18next } from '@/i18n'

import type { SomaCaseCatalogEntry, SomaCaseRunSnapshot } from '../../../../shared/soma-cases'
import { resetSomaNavigationForTests, useSomaNavigationStore } from './soma-navigation-store'
import { SomaCaseWorkbench } from './SomaCaseWorkbench'

const entry: SomaCaseCatalogEntry = {
  id: 'verified-case-001',
  version: '1.0.0',
  title: '公共数据证据地图',
  summary: '从真实公共数据完成证据整理、执行和验证。',
  domain: '医学研究',
  domainTags: ['循证医学'],
  difficulty: 'intermediate',
  estimatedMinutes: 45,
  pricingEligibility: 'free',
  requiredSkillIds: [],
  requiredConnectorIds: [],
  variables: [],
  workflowSteps: [{ id: 'fetch', needs: [], usesVariables: [] }],
  verification: {
    status: 'passed',
    verifiedAt: '2026-10-22T00:00:00.000Z',
    evidencePath: 'evidence/verification.json'
  },
  importedProjectId: 'project-1'
}

const run: SomaCaseRunSnapshot = {
  runId: '11111111-1111-4111-8111-111111111111',
  projectId: 'project-1',
  caseId: 'verified-case-001',
  version: '1.0.0',
  status: 'passed',
  startedAt: '2026-10-22T00:00:00.000Z',
  completedAt: '2026-10-22T00:01:05.000Z',
  steps: [
    {
      id: 'fetch',
      status: 'passed',
      outputs: ['results/evidence.json'],
      validation: 'passed',
      exitCode: 0,
      approvedAt: '2026-10-22T00:00:30.000Z',
      completedAt: '2026-10-22T00:01:05.000Z'
    }
  ]
}

const workbench = {
  runs: [run],
  invalidRuns: [],
  artifacts: {
    skipped: [],
    files: [
      {
        area: 'results' as const,
        bytes: 42,
        mediaType: 'application/json',
        modifiedAt: '2026-10-22T00:01:00.000Z',
        path: 'summary.json',
        projectPath: 'results/summary.json',
        textReadable: true
      },
      {
        area: 'evidence' as const,
        bytes: 80,
        mediaType: 'application/json',
        modifiedAt: '2026-10-22T00:01:00.000Z',
        path: 'verification.json',
        projectPath: 'evidence/verification.json',
        textReadable: true
      },
      {
        area: 'results' as const,
        bytes: 68,
        mediaType: 'image/png',
        modifiedAt: '2026-10-22T00:01:00.000Z',
        path: 'plot.png',
        projectPath: 'results/plot.png',
        textReadable: false
      },
      {
        area: 'results' as const,
        bytes: 320,
        mediaType: 'application/pdf',
        modifiedAt: '2026-10-22T00:01:00.000Z',
        path: 'report.pdf',
        projectPath: 'results/report.pdf',
        textReadable: false
      },
      {
        area: 'results' as const,
        bytes: 16,
        mediaType: 'application/octet-stream',
        modifiedAt: '2026-10-22T00:01:00.000Z',
        path: 'raw.bin',
        projectPath: 'results/raw.bin',
        textReadable: false
      }
    ]
  }
}

let getWorkbench: ReturnType<typeof vi.fn>
let runCase: ReturnType<typeof vi.fn>
let cancelRun: ReturnType<typeof vi.fn>
let getLatestRun: ReturnType<typeof vi.fn>
let readArtifact: ReturnType<typeof vi.fn>
let openArtifact: ReturnType<typeof vi.fn>
let readLog: ReturnType<typeof vi.fn>
let exportProject: ReturnType<typeof vi.fn>
let pickDirectory: ReturnType<typeof vi.fn>

describe('SomaCaseWorkbench', () => {
  let container: HTMLDivElement
  let root: Root

  beforeAll(async () => {
    await i18next.changeLanguage('en')
  })

  beforeEach(() => {
    getWorkbench = vi.fn().mockResolvedValue(workbench)
    runCase = vi.fn()
    cancelRun = vi.fn().mockResolvedValue({ cancelled: true, runId: run.runId })
    getLatestRun = vi.fn().mockResolvedValue(run)
    readArtifact = vi.fn().mockResolvedValue({
      ok: true,
      value: {
        area: 'results',
        bytes: 42,
        content: '{"passed":true}',
        kind: 'text',
        mediaType: 'application/json',
        path: 'summary.json',
        projectPath: 'results/summary.json',
        sha256: 'a'.repeat(64)
      }
    })
    openArtifact = vi.fn().mockResolvedValue(undefined)
    readLog = vi.fn().mockResolvedValue({
      ok: true,
      value: {
        bytes: 8,
        content: 'real log',
        path: 'logs/fetch.stdout.log',
        runId: run.runId,
        stepId: 'fetch',
        stream: 'stdout'
      }
    })
    exportProject = vi.fn().mockResolvedValue({
      ok: true,
      value: {
        exportDirectory: 'D:\\exports\\case',
        exportDirectoryName: 'case',
        fileCount: 2,
        manifestPath: 'D:\\exports\\case\\manifest.json'
      }
    })
    pickDirectory = vi.fn().mockResolvedValue('D:\\exports')
    window.api = {
      somaCases: {
        getWorkbench,
        readArtifact,
        openArtifact,
        readLog,
        exportProject,
        runCase,
        cancelRun,
        getLatestRun
      },
      storage: { pickDirectory }
    } as unknown as typeof window.api
    resetSomaNavigationForTests()
  })

  afterEach(async () => {
    await act(async () => root.unmount())
    container.remove()
    vi.restoreAllMocks()
  })

  it('renders only the recorded run and artifact data', async () => {
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)

    await act(async () =>
      root.render(
        <SomaCaseWorkbench
          entry={entry}
          projectId="project-1"
          onBack={vi.fn()}
          onOpenProject={vi.fn()}
        />
      )
    )
    await act(async () => undefined)

    expect(container.textContent).toContain('公共数据证据地图')
    expect(container.textContent).toContain('Run 1')
    expect(container.textContent).toContain('fetch')
    expect(container.textContent).toContain('Approved')
    expect(container.textContent).toContain('summary.json')
    expect(container.textContent).toContain('verification.json')
    expect(readArtifact).not.toHaveBeenCalled()
  })

  it('reads a selected artifact and a step log through the secure APIs', async () => {
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)

    await act(async () =>
      root.render(
        <SomaCaseWorkbench
          entry={entry}
          projectId="project-1"
          onBack={vi.fn()}
          onOpenProject={vi.fn()}
        />
      )
    )
    await act(async () => undefined)

    const artifact = container.querySelector<HTMLButtonElement>(
      '[data-artifact-path="results/summary.json"]'
    )
    await act(async () => artifact!.click())
    expect(readArtifact).toHaveBeenCalledWith({
      projectId: 'project-1',
      projectPath: 'results/summary.json'
    })
    expect(container.textContent).toContain('{"passed":true}')

    const stdout = [...container.querySelectorAll<HTMLButtonElement>('button')].find(
      (button) => button.textContent?.trim() === 'stdout'
    )
    await act(async () => stdout!.click())
    expect(readLog).toHaveBeenCalledWith({
      projectId: 'project-1',
      runId: run.runId,
      stepId: 'fetch',
      stream: 'stdout'
    })
    expect(container.textContent).toContain('real log')
  })

  it('renders a validated image artifact without sending it through a text decoder', async () => {
    readArtifact.mockResolvedValueOnce({
      ok: true,
      value: {
        area: 'results',
        bytes: 68,
        dataUrl: 'data:image/png;base64,iVBORw0KGgo=',
        kind: 'image',
        mediaType: 'image/png',
        path: 'plot.png',
        projectPath: 'results/plot.png',
        sha256: 'b'.repeat(64)
      }
    })
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)

    await act(async () =>
      root.render(
        <SomaCaseWorkbench
          entry={entry}
          projectId="project-1"
          onBack={vi.fn()}
          onOpenProject={vi.fn()}
        />
      )
    )
    await act(async () => undefined)

    const imageButton = container.querySelector<HTMLButtonElement>(
      '[data-artifact-path="results/plot.png"]'
    )
    await act(async () => imageButton!.click())

    expect(readArtifact).toHaveBeenCalledWith({
      projectId: 'project-1',
      projectPath: 'results/plot.png'
    })
    expect(container.querySelector<HTMLImageElement>('img[alt="plot.png"]')?.src).toBe(
      'data:image/png;base64,iVBORw0KGgo='
    )
  })

  it('opens a signature-checked PDF through the case-scoped system command', async () => {
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)

    await act(async () =>
      root.render(
        <SomaCaseWorkbench
          entry={entry}
          projectId="project-1"
          onBack={vi.fn()}
          onOpenProject={vi.fn()}
        />
      )
    )
    await act(async () => undefined)

    const pdfButton = container.querySelector<HTMLButtonElement>(
      '[data-artifact-path="results/report.pdf"]'
    )
    await act(async () => pdfButton!.click())

    expect(openArtifact).toHaveBeenCalledWith({
      projectId: 'project-1',
      projectPath: 'results/report.pdf'
    })
    expect(readArtifact).not.toHaveBeenCalled()
    expect(
      container.querySelector<HTMLButtonElement>('[data-artifact-path="results/raw.bin"]')?.disabled
    ).toBe(true)
  })

  it('stops an active case run through the cancellation API', async () => {
    let resolveRun!: (value: SomaCaseRunSnapshot) => void
    runCase.mockImplementation(
      () =>
        new Promise<SomaCaseRunSnapshot>((resolvePromise) => {
          resolveRun = resolvePromise
        })
    )
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)

    await act(async () =>
      root.render(
        <SomaCaseWorkbench
          entry={entry}
          projectId="project-1"
          onBack={vi.fn()}
          onOpenProject={vi.fn()}
        />
      )
    )
    await act(async () => undefined)

    const runButton = container.querySelector<HTMLButtonElement>('[data-case-action="run-case"]')
    await act(async () => runButton!.click())
    const cancelButton = container.querySelector<HTMLButtonElement>(
      '[data-case-action="cancel-run"]'
    )
    expect(cancelButton).not.toBeNull()
    await act(async () => cancelButton!.click())
    expect(cancelRun).toHaveBeenCalledWith({ projectId: 'project-1' })

    await act(async () => {
      resolveRun({
        ...run,
        status: 'cancelled',
        steps: [
          {
            ...run.steps[0]!,
            status: 'cancelled',
            validation: 'not-run'
          }
        ]
      })
    })
    await act(async () => undefined)
    expect(container.textContent).toContain('Run cancelled.')
  })

  it('exports only after a real directory is selected', async () => {
    pickDirectory.mockResolvedValue(null)
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)

    await act(async () =>
      root.render(
        <SomaCaseWorkbench
          entry={entry}
          projectId="project-1"
          onBack={vi.fn()}
          onOpenProject={vi.fn()}
        />
      )
    )
    await act(async () => undefined)

    const exportButton = [...container.querySelectorAll<HTMLButtonElement>('button')].find(
      (button) => button.textContent?.includes('Export to Codex')
    )
    await act(async () => exportButton!.click())
    expect(exportProject).not.toHaveBeenCalled()

    pickDirectory.mockResolvedValue('D:\\exports')
    await act(async () => exportButton!.click())
    expect(exportProject).toHaveBeenCalledWith({
      projectId: 'project-1',
      targetDirectory: 'D:\\exports',
      runId: run.runId
    })
    expect(container.textContent).toContain('Exported 2 files to D:\\exports\\case.')
  })

  it('blocks new runs after withdrawal while keeping existing files exportable', async () => {
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)

    await act(async () =>
      root.render(
        <SomaCaseWorkbench
          entry={{
            ...entry,
            commerce: { status: 'withdrawn', withdrawalReason: 'suspended' }
          }}
          projectId="project-1"
          onBack={vi.fn()}
          onOpenProject={vi.fn()}
        />
      )
    )
    await act(async () => undefined)

    expect(container.querySelector('[data-case-withdrawn="true"]')).not.toBeNull()
    expect(
      container.querySelector<HTMLButtonElement>('[data-case-action="run-case"]')?.disabled
    ).toBe(true)
    const exportButton = [...container.querySelectorAll<HTMLButtonElement>('button')].find(
      (button) => button.textContent?.includes('Export to Codex')
    )
    expect(exportButton?.disabled).toBe(false)
  })

  it('requires an explicit approval for each gated step before starting a run', async () => {
    runCase.mockResolvedValue(run)
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)

    await act(async () =>
      root.render(
        <SomaCaseWorkbench
          entry={{
            ...entry,
            workflowSteps: [{ id: 'fetch', needs: [], usesVariables: [], requiresApproval: true }]
          }}
          projectId="project-1"
          onBack={vi.fn()}
          onOpenProject={vi.fn()}
        />
      )
    )
    await act(async () => undefined)

    const runButton = container.querySelector<HTMLButtonElement>('[data-case-action="run-case"]')
    expect(container.querySelector('[data-case-approvals="required"]')).not.toBeNull()
    expect(runButton?.disabled).toBe(true)

    const approval = container.querySelector<HTMLInputElement>('[data-case-approval-step="fetch"]')
    await act(async () => approval!.click())
    expect(runButton?.disabled).toBe(false)

    await act(async () => runButton!.click())
    expect(runCase).toHaveBeenCalledWith({
      projectId: 'project-1',
      mode: 'full',
      variables: {},
      approvedStepIds: ['fetch']
    })
    expect(container.querySelector('[data-step-approved="fetch"]')).not.toBeNull()
  })

  it('marks Research Replay unavailable until the case project has a recorded session', async () => {
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)

    await act(async () =>
      root.render(
        <SomaCaseWorkbench
          entry={entry}
          projectId="project-1"
          onBack={vi.fn()}
          onOpenProject={vi.fn()}
        />
      )
    )
    await act(async () => undefined)

    const replay = container.querySelector<HTMLButtonElement>(
      '[data-case-action="view-research-replay"]'
    )
    expect(replay).not.toBeNull()
    expect(replay?.dataset.replayAvailable).toBe('false')
    expect(replay?.disabled).toBe(true)
    expect(replay?.getAttribute('aria-label')).toBe(
      'No recorded research is available to replay yet.'
    )
  })

  it('opens the recorded research replay after a passed case run', async () => {
    const onViewReplay = vi.fn()
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)

    await act(async () =>
      root.render(
        <SomaCaseWorkbench
          entry={entry}
          projectId="project-1"
          onBack={vi.fn()}
          onOpenProject={vi.fn()}
          onViewReplay={onViewReplay}
        />
      )
    )
    await act(async () => undefined)

    const replay = container.querySelector<HTMLButtonElement>(
      '[data-case-action="view-research-replay"]'
    )
    expect(replay).not.toBeNull()
    expect(replay?.dataset.replayAvailable).toBe('true')
    expect(replay?.disabled).toBe(false)
    expect(replay?.textContent).toContain('Research replay')
    await act(async () => replay!.click())
    expect(onViewReplay).toHaveBeenCalledTimes(1)
  })

  it('blocks a run until missing pinned resources are installed and links to them', async () => {
    getWorkbench.mockResolvedValue({
      ...workbench,
      resourceCheck: {
        status: 'action-required',
        checked: 2,
        issues: [
          {
            kind: 'skill',
            id: 'literature-review',
            reason: 'missing',
            message: 'Install the literature-review skill to run this case.'
          },
          {
            kind: 'connector',
            id: 'pubmed',
            reason: 'version-mismatch',
            lockedVersion: '2.0.0',
            availableVersion: '1.0.0',
            message: 'The enabled PubMed connector does not match the pinned version.'
          }
        ]
      }
    })
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)

    await act(async () =>
      root.render(
        <SomaCaseWorkbench
          entry={entry}
          projectId="project-1"
          onBack={vi.fn()}
          onOpenProject={vi.fn()}
        />
      )
    )
    await act(async () => undefined)

    expect(container.querySelector('[data-testid="case-resource-check"]')).not.toBeNull()
    expect(container.textContent).toContain('Required resources are not ready')
    expect(container.textContent).toContain('literature-review')
    expect(container.textContent).toContain('pubmed')
    expect(
      container.querySelector<HTMLButtonElement>('[data-case-action="run-case"]')?.disabled
    ).toBe(true)

    const skills = container.querySelector<HTMLButtonElement>(
      '[data-case-resource-action="skills"]'
    )
    expect(skills).not.toBeNull()
    await act(async () => skills?.click())
    expect(useSomaNavigationStore.getState().page).toBe('skills')

    const connectors = container.querySelector<HTMLButtonElement>(
      '[data-case-resource-action="connectors"]'
    )
    await act(async () => connectors?.click())
    expect(useSomaNavigationStore.getState().page).toBe('connectors')
  })

  it('shows the current step while a case run is still executing', async () => {
    const runningRun: SomaCaseRunSnapshot = {
      ...run,
      status: 'running',
      completedAt: undefined,
      steps: [{ ...run.steps[0], status: 'running', completedAt: undefined }]
    }
    let resolveRun: ((value: SomaCaseRunSnapshot) => void) | undefined
    runCase.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveRun = resolve
        })
    )
    getLatestRun.mockResolvedValue(runningRun)
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)

    await act(async () =>
      root.render(
        <SomaCaseWorkbench
          entry={entry}
          projectId="project-1"
          onBack={vi.fn()}
          onOpenProject={vi.fn()}
        />
      )
    )
    await act(async () => undefined)

    const runButton = container.querySelector<HTMLButtonElement>('[data-case-action="run-case"]')
    await act(async () => {
      runButton?.click()
      await Promise.resolve()
      await Promise.resolve()
    })

    await waitFor(() =>
      expect(container.querySelector('[data-testid="case-run-progress"]')).not.toBeNull()
    )
    expect(container.textContent).toContain('Case run in progress')
    expect(container.textContent).toContain('Current step: fetch')

    await act(async () => {
      resolveRun?.(run)
      await Promise.resolve()
    })
  })
})
