// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { Project } from '../../../../shared/projects'
import { createInitialProjectState, useProjectStore } from '@/stores/project-store'

import {
  ensureSomaDefaultResearchProject,
  findSomaDefaultResearchProject,
  readSomaDefaultResearchProjectId,
  resetSomaDefaultResearchProjectForTests
} from './soma-default-research-project'

const project = (overrides: Partial<Project> = {}): Project => ({
  id: 'default-project',
  name: 'My research',
  description: '',
  agentContext: '',
  isExample: false,
  createdAt: 1,
  updatedAt: 1,
  ...overrides
})

const setProjectsApi = (
  ensureDefaultResearch: ReturnType<typeof vi.fn>,
  create = vi.fn()
): void => {
  window.api = {
    projects: {
      create,
      ensureDefaultResearch,
      list: vi.fn().mockResolvedValue(useProjectStore.getState().projects)
    }
  } as unknown as Window['api']
}

describe('Soma default research project', () => {
  beforeEach(() => {
    window.localStorage.clear()
    resetSomaDefaultResearchProjectForTests()
    useProjectStore.setState(createInitialProjectState())
  })

  afterEach(() => {
    vi.restoreAllMocks()
    window.localStorage.clear()
    resetSomaDefaultResearchProjectForTests()
  })

  it('creates one default project and reuses it for later entry points', async () => {
    const created = project()
    const ensureDefaultResearch = vi.fn().mockResolvedValue({ project: created, created: true })
    setProjectsApi(ensureDefaultResearch)
    useProjectStore.setState({ isLoaded: true })

    await expect(ensureSomaDefaultResearchProject('My research')).resolves.toEqual(created)
    await expect(ensureSomaDefaultResearchProject('My research')).resolves.toEqual(created)

    expect(ensureDefaultResearch).toHaveBeenCalledTimes(2)
    expect(ensureDefaultResearch).toHaveBeenCalledWith({ name: 'My research' })
    expect(readSomaDefaultResearchProjectId()).toBe('default-project')
    expect(findSomaDefaultResearchProject(useProjectStore.getState().projects)?.id).toBe(
      'default-project'
    )
  })

  it('never reuses the most recently updated project when no default has been recorded', async () => {
    const newest = project({ id: 'newest-project', name: 'Unrelated work', updatedAt: 100 })
    const created = project()
    const ensureDefaultResearch = vi.fn().mockResolvedValue({ project: created, created: true })
    setProjectsApi(ensureDefaultResearch)
    useProjectStore.setState({ isLoaded: true, projects: [newest] })

    await expect(ensureSomaDefaultResearchProject('我的研究')).resolves.toEqual(created)

    expect(ensureDefaultResearch).toHaveBeenCalledWith({ name: '我的研究' })
    expect(readSomaDefaultResearchProjectId()).toBe('default-project')
  })

  it('replaces an archived default instead of attaching research to it', async () => {
    const archived = project({ id: 'archived-default', archivedAt: 4 })
    const created = project({ id: 'replacement-default' })
    const ensureDefaultResearch = vi.fn().mockResolvedValue({ project: created, created: true })
    setProjectsApi(ensureDefaultResearch)
    useProjectStore.setState({ isLoaded: true, projects: [archived] })
    window.localStorage.setItem('soma.product.default-research-project.v1', archived.id)

    await expect(ensureSomaDefaultResearchProject('My research')).resolves.toEqual(created)

    expect(ensureDefaultResearch).toHaveBeenCalledWith({
      name: 'My research',
      existingProjectId: 'archived-default'
    })
    expect(readSomaDefaultResearchProjectId()).toBe('replacement-default')
  })

  it('shares one in-flight creation across concurrent clicks', async () => {
    let resolveCreate: ((value: { project: Project; created: boolean }) => void) | undefined
    const ensureDefaultResearch = vi.fn().mockReturnValue(
      new Promise<{ project: Project; created: boolean }>((resolve) => {
        resolveCreate = resolve
      })
    )
    setProjectsApi(ensureDefaultResearch)
    useProjectStore.setState({ isLoaded: true })

    const first = ensureSomaDefaultResearchProject('My research')
    const second = ensureSomaDefaultResearchProject('My research')
    await Promise.resolve()
    expect(ensureDefaultResearch).toHaveBeenCalledTimes(1)

    resolveCreate?.({ project: project(), created: true })
    await expect(Promise.all([first, second])).resolves.toEqual([project(), project()])
    expect(ensureDefaultResearch).toHaveBeenCalledTimes(1)
  })
})
