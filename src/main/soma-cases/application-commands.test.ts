import { describe, expect, it, vi } from 'vitest'

import { createApplicationCommandRouter } from '../application-command-router'
import { createCallerContext } from '../caller-context'

import {
  registerSomaCaseApplicationCommands,
  somaCaseApplicationCommandGroup,
  type SomaCaseApplicationCommandDependencies
} from './application-commands'

const invocation = <Args extends readonly unknown[]>(args: Args) => ({
  args,
  callerContext: createCallerContext({
    clientId: 'renderer-1',
    lifecycleClientId: 'electron:renderer-1',
    leaseId: 'lease',
    surface: 'electron',
    location: 'local',
    principalKind: 'human',
    actionOrigin: 'human'
  }),
  callerLease: {
    leaseId: 'lease',
    generation: 1,
    signal: new AbortController().signal,
    isCurrent: () => true
  }
})

const catalogEntry = {
  id: 'verified-case-001',
  version: '1.0.0',
  title: 'Complex case',
  summary: 'A complete, verified research case.',
  domain: 'Medicine',
  domainTags: ['Evidence'],
  difficulty: 'advanced' as const,
  estimatedMinutes: 60,
  pricingEligibility: 'paid-eligible' as const,
  requiredSkillIds: ['skill-1'],
  requiredConnectorIds: ['connector-1'],
  variables: [],
  workflowSteps: [{ id: 'step-1', needs: [], usesVariables: [] }],
  verification: {
    status: 'passed' as const,
    verifiedAt: '2026-10-22T00:00:00.000Z',
    evidencePath: 'evidence/verification.json'
  },
  importedProjectId: 'project-1'
}

const runSnapshot = {
  runId: '11111111-1111-4111-8111-111111111111',
  projectId: 'project-1',
  caseId: 'verified-case-001',
  version: '1.0.0',
  status: 'passed' as const,
  startedAt: '2026-10-22T00:00:00.000Z',
  completedAt: '2026-10-22T00:01:00.000Z',
  steps: [
    {
      id: 'step-1',
      status: 'passed' as const,
      outputs: ['results/evidence.json'],
      validation: 'passed' as const
    }
  ]
}

type DependencyOverrides = Partial<
  Omit<
    SomaCaseApplicationCommandDependencies,
    'catalog' | 'commerce' | 'exporter' | 'inspection' | 'runner'
  >
> & {
  catalog?: Partial<SomaCaseApplicationCommandDependencies['catalog']>
  commerce?: Partial<SomaCaseApplicationCommandDependencies['commerce']>
  exporter?: Partial<SomaCaseApplicationCommandDependencies['exporter']>
  inspection?: Partial<SomaCaseApplicationCommandDependencies['inspection']>
  runner?: Partial<SomaCaseApplicationCommandDependencies['runner']>
}

const dependencies = (
  overrides: DependencyOverrides = {}
): SomaCaseApplicationCommandDependencies => {
  const base = {
    catalog: {
      list: vi.fn(async () => [catalogEntry]),
      findImportedProjectCase: vi.fn(async () => catalogEntry),
      getImportedProjectReceipt: vi.fn(async () => ({
        schemaVersion: 1 as const,
        caseId: 'verified-case-001',
        version: '1.0.0',
        title: 'Complex case',
        importedAt: '2026-10-22T00:00:00.000Z'
      })),
      authorizeCaseAccess: vi.fn(async () => undefined),
      importCase: vi.fn(async () => ({
      project: { id: 'project-1' } as never,
      output: {
        projectId: 'project-1',
        caseId: 'verified-case-001',
        version: '1.0.0',
        title: 'Complex case',
        created: true
      },
      summary: {
        id: 'verified-case-001',
        version: '1.0.0',
        title: 'Complex case',
        domain: 'Medicine',
        difficulty: 'advanced' as const,
        estimatedMinutes: 60,
        pricingEligibility: 'paid-eligible' as const,
        requiredSkillIds: ['skill-1'],
        requiredConnectorIds: ['connector-1']
      }
      }))
    },
    commerce: {
      getCurrentAccountId: vi.fn(async () => 'account-1'),
      getCaseAccess: vi.fn(async () => ({
        caseId: 'verified-case-001',
        access: 'entitled' as const
      }))
    },
    exporter: { exportProject: vi.fn() },
    inspection: {
      getRun: vi.fn(),
      listArtifacts: vi.fn(async () => ({
        ok: true as const,
        value: { files: [], skipped: [] }
      })),
      listRuns: vi.fn(async () => ({ ok: true as const, value: { runs: [], invalidRuns: [] } })),
      readArtifact: vi.fn(),
      resolveArtifactForSystemOpen: vi.fn(),
      readLog: vi.fn()
    } as unknown as SomaCaseApplicationCommandDependencies['inspection'],
    openPath: vi.fn(async () => ''),
    inspectResources: vi.fn(async () => ({
      status: 'ready' as const,
      checked: 2,
      issues: []
    })),
    runner: {
      cancel: vi.fn(async () => ({ cancelled: true, runId: runSnapshot.runId })),
      latest: vi.fn(),
      run: vi.fn(async () => runSnapshot)
    },
    onProjectCreated: vi.fn()
  }
  return {
    ...base,
    ...overrides,
    catalog: { ...base.catalog, ...overrides.catalog },
    commerce: { ...base.commerce, ...overrides.commerce },
    exporter: { ...base.exporter, ...overrides.exporter },
    inspection: { ...base.inspection, ...overrides.inspection },
    openPath: overrides.openPath ?? base.openPath,
    inspectResources: overrides.inspectResources ?? base.inspectResources,
    runner: { ...base.runner, ...overrides.runner }
  } as SomaCaseApplicationCommandDependencies
}

const command = (name: string) => {
  const found = somaCaseApplicationCommandGroup.commands.find((entry) => entry.name === name)
  if (!found) throw new Error(`Missing test command ${name}`)
  return found
}

describe('Soma case application command entitlement gates', () => {
  it('rejects import before the catalog can copy a case without entitlement', async () => {
    const router = createApplicationCommandRouter()
    const deps = dependencies({
      catalog: {
        list: vi.fn(async () => [catalogEntry]),
        findImportedProjectCase: vi.fn(async () => catalogEntry),
        importCase: vi.fn(),
        authorizeCaseAccess: vi.fn(async () => {
          throw new Error('需要购买')
        })
      }
    })
    registerSomaCaseApplicationCommands(router.registrar, deps)

    await expect(
      router.dispatcher.invoke(
        command('soma-cases:import'),
        invocation([{ caseId: 'verified-case-001', version: '1.0.0' }])
      )
    ).rejects.toThrow('需要购买')
    expect(deps.catalog.importCase).not.toHaveBeenCalled()
  })

  it('imports only after entitlement succeeds', async () => {
    const router = createApplicationCommandRouter()
    const deps = dependencies()
    registerSomaCaseApplicationCommands(router.registrar, deps)

    await expect(
      router.dispatcher.invoke(
        command('soma-cases:import'),
        invocation([{ caseId: 'verified-case-001', version: '1.0.0' }])
      )
    ).resolves.toMatchObject({ projectId: 'project-1', caseId: 'verified-case-001' })
    expect(deps.catalog.authorizeCaseAccess).toHaveBeenCalledWith(catalogEntry)
    expect(deps.onProjectCreated).toHaveBeenCalledOnce()
  })

  it('resolves the imported case before running and rechecks entitlement', async () => {
    const router = createApplicationCommandRouter()
    const deps = dependencies()
    registerSomaCaseApplicationCommands(router.registrar, deps)

    await expect(
      router.dispatcher.invoke(
        command('soma-cases:run'),
        invocation([{ projectId: 'project-1', mode: 'full' }])
      )
    ).resolves.toEqual(runSnapshot)
    expect(deps.catalog.authorizeCaseAccess).toHaveBeenCalledWith(catalogEntry)
    expect(deps.runner.run).toHaveBeenCalledWith('project-1', {
      mode: 'full',
      variables: undefined,
      approvedStepIds: undefined
    })
  })

  it('rejects a project that is not an imported case before touching the runner', async () => {
    const router = createApplicationCommandRouter()
    const deps = dependencies({
      catalog: {
        list: vi.fn(async () => []),
        findImportedProjectCase: vi.fn(async () => catalogEntry),
        importCase: vi.fn(),
        authorizeCaseAccess: vi.fn(async () => undefined)
      }
    })
    registerSomaCaseApplicationCommands(router.registrar, deps)

    await expect(
      router.dispatcher.invoke(
        command('soma-cases:run'),
        invocation([{ projectId: 'ordinary-project', mode: 'full' }])
      )
    ).rejects.toThrow('不是目录中的科研案例')
    expect(deps.catalog.authorizeCaseAccess).not.toHaveBeenCalled()
    expect(deps.runner.run).not.toHaveBeenCalled()
  })

  it('cancels the active run without rechecking commerce entitlement', async () => {
    const router = createApplicationCommandRouter()
    const deps = dependencies()
    const authorizeCaseAccess = vi.mocked(deps.catalog.authorizeCaseAccess)
    authorizeCaseAccess.mockClear()
    registerSomaCaseApplicationCommands(router.registrar, deps)

    await expect(
      router.dispatcher.invoke(
        command('soma-cases:cancel'),
        invocation([{ projectId: 'project-1', runId: runSnapshot.runId }])
      )
    ).resolves.toEqual({ cancelled: true, runId: runSnapshot.runId })
    expect(deps.runner.cancel).toHaveBeenCalledWith('project-1', runSnapshot.runId)
    expect(authorizeCaseAccess).not.toHaveBeenCalled()
  })

  it('blocks export when the imported paid case Project belongs to another Soma account', async () => {
    const router = createApplicationCommandRouter()
    const deps = dependencies({
      catalog: {
        getImportedProjectReceipt: vi.fn(async () => ({
          schemaVersion: 1 as const,
          caseId: 'verified-case-001',
          version: '1.0.0',
          title: 'Complex case',
          importedAt: '2026-10-22T00:00:00.000Z',
          entitlementAccountId: '11111111-1111-4111-8111-111111111111'
        }))
      },
      commerce: {
        getCurrentAccountId: vi.fn(async () => '22222222-2222-4222-8222-222222222222'),
        getCaseAccess: vi.fn(async () => ({
          caseId: 'verified-case-001',
          access: 'entitled' as const
        }))
      }
    })
    registerSomaCaseApplicationCommands(router.registrar, deps)

    await expect(
      router.dispatcher.invoke(
        command('soma-cases:export-project'),
        invocation([
          {
            projectId: 'project-1',
            targetDirectory: 'D:\\exports'
          }
        ])
      )
    ).rejects.toThrow('属于另一个 Soma 账号')
    expect(deps.exporter.exportProject).not.toHaveBeenCalled()
  })

  it('opens only a validated imported-case artifact after the account gate passes', async () => {
    const router = createApplicationCommandRouter()
    const deps = dependencies()
    vi.mocked(deps.inspection.resolveArtifactForSystemOpen).mockResolvedValue({
      absolutePath: 'D:\\data\\project-1\\results\\report.pdf',
      bytes: 128,
      mediaType: 'application/pdf',
      projectPath: 'results/report.pdf'
    })
    registerSomaCaseApplicationCommands(router.registrar, deps)

    await expect(
      router.dispatcher.invoke(
        command('soma-cases:open-artifact'),
        invocation([{ projectId: 'project-1', projectPath: 'results/report.pdf' }])
      )
    ).resolves.toBeUndefined()
    expect(deps.inspection.resolveArtifactForSystemOpen).toHaveBeenCalledWith(
      'project-1',
      'results/report.pdf'
    )
    expect(deps.openPath).toHaveBeenCalledWith('D:\\data\\project-1\\results\\report.pdf')
  })

  it('does not inspect or open an artifact when the case Project belongs to another account', async () => {
    const router = createApplicationCommandRouter()
    const deps = dependencies({
      catalog: {
        getImportedProjectReceipt: vi.fn(async () => ({
          schemaVersion: 1 as const,
          caseId: 'verified-case-001',
          version: '1.0.0',
          title: 'Complex case',
          importedAt: '2026-10-22T00:00:00.000Z',
          entitlementAccountId: '11111111-1111-4111-8111-111111111111'
        }))
      },
      commerce: {
        getCurrentAccountId: vi.fn(async () => '22222222-2222-4222-8222-222222222222'),
        getCaseAccess: vi.fn(async () => ({
          caseId: 'verified-case-001',
          access: 'entitled' as const
        }))
      }
    })
    registerSomaCaseApplicationCommands(router.registrar, deps)

    await expect(
      router.dispatcher.invoke(
        command('soma-cases:open-artifact'),
        invocation([{ projectId: 'project-1', projectPath: 'results/report.pdf' }])
      )
    ).rejects.toThrow('属于另一个 Soma 账号')
    expect(deps.inspection.resolveArtifactForSystemOpen).not.toHaveBeenCalled()
    expect(deps.openPath).not.toHaveBeenCalled()
  })

  it('rechecks entitlement for a legacy paid receipt without an account binding', async () => {
    const router = createApplicationCommandRouter()
    const deps = dependencies({
      commerce: {
        getCurrentAccountId: vi.fn(async () => '22222222-2222-4222-8222-222222222222'),
        getCaseAccess: vi.fn(async () => ({
          caseId: 'verified-case-001',
          access: 'purchase-required' as const,
          message: '需要购买该案例'
        }))
      }
    })
    registerSomaCaseApplicationCommands(router.registrar, deps)

    await expect(
      router.dispatcher.invoke(
        command('soma-cases:get-workbench'),
        invocation(['project-1'])
      )
    ).rejects.toThrow('需要购买该案例')
    expect(deps.inspection.listRuns).not.toHaveBeenCalled()

    await expect(
      router.dispatcher.invoke(
        command('soma-cases:export-project'),
        invocation([{ projectId: 'project-1', targetDirectory: 'D:\\exports' }])
      )
    ).rejects.toThrow('需要购买该案例')
    expect(deps.exporter.exportProject).not.toHaveBeenCalled()
  })

  it('returns the run-time resource preflight with the workbench', async () => {
    const router = createApplicationCommandRouter()
    const deps = dependencies({
      inspectResources: vi.fn(async () => ({
        status: 'action-required' as const,
        checked: 2,
        issues: [
          {
            kind: 'skill' as const,
            id: 'literature-review',
            reason: 'missing' as const,
            lockedVersion: '1.0.0',
            message: 'skill:literature-review 1.0.0 is not installed or enabled.'
          }
        ]
      }))
    })
    registerSomaCaseApplicationCommands(router.registrar, deps)

    await expect(
      router.dispatcher.invoke(
        command('soma-cases:get-workbench'),
        invocation(['project-1'])
      )
    ).resolves.toMatchObject({
      resourceCheck: {
        status: 'action-required',
        checked: 2,
        issues: [{ kind: 'skill', id: 'literature-review', reason: 'missing' }]
      }
    })
  })

  it('returns the exact installed case entry for an older local project', async () => {
    const router = createApplicationCommandRouter()
    const installed = {
      ...catalogEntry,
      version: '1.0.0',
      installedVersion: '1.0.0'
    }
    const deps = dependencies({
      catalog: {
        findImportedProjectCase: vi.fn(async () => installed)
      }
    })
    registerSomaCaseApplicationCommands(router.registrar, deps)

    await expect(
      router.dispatcher.invoke(command('soma-cases:get-installed-case'), invocation(['project-1']))
    ).resolves.toMatchObject({
      id: 'verified-case-001',
      version: '1.0.0',
      importedProjectId: 'project-1',
      installedVersion: '1.0.0'
    })
  })
})
