// @vitest-environment jsdom
import { act } from 'react'
import { fireEvent } from '@testing-library/react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { SpecialistMarketplace } from './SpecialistMarketplace'
import { resetMarketplaceStoreForTests, useMarketplaceStore } from '../../stores/marketplace-store'
import { useSettingsStore } from '../../stores/settings-store'
import { useSpecialistStore } from '../../stores/specialist-store'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let container: HTMLDivElement
let root: Root

const deferred = <Value,>(): {
  promise: Promise<Value>
  resolve: (value: Value) => void
  reject: (reason?: unknown) => void
} => {
  let resolve!: (value: Value) => void
  let reject!: (reason?: unknown) => void
  return {
    promise: new Promise<Value>((done, fail) => {
      resolve = done
      reject = fail
    }),
    resolve,
    reject
  }
}

const release = {
  sourceId: 'github-example',
  specialistId: 'example-specialist',
  displayName: 'Example Specialist',
  summary: 'Focused research workflows.',
  author: 'Example Author',
  publisher: { id: 'example', name: 'Example Publisher' },
  version: '2.0.0',
  repository: 'https://github.com/example/upstream',
  commit: 'a'.repeat(40),
  license: 'MIT',
  compressedBytes: 100,
  uncompressedBytes: 200,
  fileCount: 2,
  defaultSkillIds: [],
  defaultConnectorIds: [],
  skills: [],
  connectors: []
}

beforeEach(() => {
  resetMarketplaceStoreForTests()
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  window.api = {
    specialist: {
      cancelMarketplaceCandidate: vi.fn().mockResolvedValue(undefined),
      listMarketplace: vi.fn().mockResolvedValue({
        sources: [],
        failures: [],
        specialists: []
      }),
      prepareMarketplaceInstall: vi.fn()
    }
  } as never
  useSpecialistStore.setState({ items: [] })
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  vi.restoreAllMocks()
})

describe('Specialist release details', () => {
  it('retries a transient release load failure without leaving the Specialist', async () => {
    window.api.specialist.getMarketplaceRelease = vi
      .fn()
      .mockRejectedValueOnce(new Error('Temporary network failure'))
      .mockResolvedValueOnce(release)

    await act(async () => {
      root.render(
        <SpecialistMarketplace
          view={{
            kind: 'marketplace-release',
            sourceId: 'github-example',
            id: 'example-specialist',
            version: '2.0.0'
          }}
          onNavigate={vi.fn()}
        />
      )
    })

    expect(container.textContent).toContain('Could not load this Specialist release.')
    await act(async () => {
      fireEvent.click(
        Array.from(container.querySelectorAll('button')).find(
          (button) => button.textContent?.trim() === 'Retry'
        )!
      )
    })

    expect(container.textContent).toContain('Example Specialist')
    expect(window.api.specialist.getMarketplaceRelease).toHaveBeenCalledTimes(2)
  })

  it('refreshes a stale catalogue and navigates to the replacement Specialist version', async () => {
    const onNavigate = vi.fn()
    const refreshedListing = {
      sourceId: 'github-example',
      sourceName: 'Example Marketplace',
      sourceTrust: 'official' as const,
      id: 'example-specialist',
      displayName: 'Example Specialist',
      summary: 'Focused research workflows.',
      publisher: { id: 'example', name: 'Example Publisher' },
      version: '2.0.1'
    }
    window.api.specialist.getMarketplaceRelease = vi
      .fn()
      .mockRejectedValue(new Error('Release was replaced'))
    window.api.specialist.listMarketplace = vi.fn().mockResolvedValue({
      sources: [],
      failures: [],
      specialists: [refreshedListing]
    })
    useMarketplaceStore.setState({
      snapshot: {
        sources: [],
        failures: [],
        specialists: [
          {
            ...refreshedListing,
            version: '2.0.0'
          }
        ]
      }
    })

    await act(async () => {
      root.render(
        <SpecialistMarketplace
          view={{
            kind: 'marketplace-release',
            sourceId: 'github-example',
            id: 'example-specialist',
            version: '2.0.0'
          }}
          onNavigate={onNavigate}
        />
      )
    })
    await act(async () => {
      fireEvent.click(
        Array.from(container.querySelectorAll('button')).find(
          (button) => button.textContent?.trim() === 'Retry'
        )!
      )
    })

    expect(window.api.specialist.listMarketplace).toHaveBeenCalledWith({ forceRefresh: true })
    expect(onNavigate).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'marketplace-release',
        id: 'example-specialist',
        version: '2.0.1',
        sourceName: 'Example Marketplace'
      })
    )
  })

  it('returns a Specialist release to the Specialist library', async () => {
    const onNavigate = vi.fn()
    window.api.specialist.getMarketplaceRelease = vi.fn().mockResolvedValue(release)

    await act(async () => {
      root.render(
        <SpecialistMarketplace
          view={{
            kind: 'marketplace-release',
            sourceId: 'github-example',
            id: 'example-specialist',
            version: '2.0.0'
          }}
          onNavigate={onNavigate}
        />
      )
    })

    expect(container.textContent).toContain('Example Specialist')
    expect(container.querySelector('[data-testid="specialist-runtime-facts"]')).toBeTruthy()
    fireEvent.click(container.querySelector('[data-testid="specialist-marketplace-back"]')!)
    expect(onNavigate).toHaveBeenLastCalledWith({ kind: 'list' })
  })

  it('keeps capability details collapsed while allowing every optional Skill to remain deselected', async () => {
    window.api.specialist.getMarketplaceRelease = vi.fn().mockResolvedValue({
      ...release,
      skills: [
        {
          id: 'example-skill',
          name: 'example-skill',
          displayName: 'Example Skill',
          description: 'Optional workflow.',
          fileCount: 1,
          uncompressedBytes: 100
        }
      ]
    })

    await act(async () => {
      root.render(
        <SpecialistMarketplace
          view={{
            kind: 'marketplace-release',
            sourceId: 'github-example',
            id: 'example-specialist',
            version: '2.0.0'
          }}
          onNavigate={vi.fn()}
        />
      )
    })

    expect(container.textContent).toContain('0 of 1 included')
    expect(container.textContent).not.toContain('Publisher:')
    expect(container.textContent).not.toContain('Author:')
    expect(container.querySelectorAll('input[type="checkbox"]')).toHaveLength(0)
    const skills = Array.from(container.querySelectorAll('button')).find((button) =>
      button.textContent?.includes('Skills')
    )
    const connectors = Array.from(container.querySelectorAll('button')).find((button) =>
      button.textContent?.includes('Connectors')
    )
    expect(skills?.querySelector('.lucide-scroll-text')).not.toBeNull()
    expect(connectors?.querySelector('svg > rect[x="14.5"]')).not.toBeNull()
    expect(skills?.getAttribute('aria-expanded')).toBe('false')
    fireEvent.click(skills!)
    expect(skills?.getAttribute('aria-expanded')).toBe('true')
    expect(container.querySelectorAll('input[type="checkbox"]')).toHaveLength(1)
    expect(
      Array.from(container.querySelectorAll('button')).find((button) =>
        button.textContent?.includes('Install Specialist')
      )?.disabled
    ).toBe(false)
  })

  it('disables Marketplace Specialist writes when the host surface omits them (Remote Web)', async () => {
    const specialistApi = window.api.specialist as unknown as Record<string, unknown>
    delete specialistApi.prepareMarketplaceInstall
    window.api.specialist.getMarketplaceRelease = vi.fn().mockResolvedValue(release)

    await act(async () => {
      root.render(
        <SpecialistMarketplace
          view={{
            kind: 'marketplace-release',
            sourceId: 'github-example',
            id: 'example-specialist',
            version: '2.0.0'
          }}
          onNavigate={vi.fn()}
        />
      )
    })
    fireEvent.click(
      Array.from(container.querySelectorAll('button')).find((item) =>
        item.textContent?.includes('Skills')
      )!
    )
    const install = Array.from(container.querySelectorAll('button')).find((item) =>
      item.textContent?.includes('Install Specialist')
    )
    expect(install).toBeDefined()
    expect(install!.disabled).toBe(true)
  })

  it('pauses an update only when replacing local changes needs confirmation', async () => {
    const onNavigate = vi.fn()
    const loadSkills = vi
      .spyOn(useSettingsStore.getState(), 'loadSkills')
      .mockResolvedValue(undefined)
    window.api.specialist.getMarketplaceRelease = vi.fn().mockResolvedValue(release)
    window.api.specialist.prepareMarketplaceInstall = vi.fn().mockResolvedValue({
      release: {},
      package: {
        candidateToken: 'update-candidate',
        diagnostics: [],
        installable: true,
        overwrite: {
          id: 'example-specialist',
          target: 'custom',
          currentVersion: '1.0.0',
          incomingVersion: '2.0.0',
          modifiedSinceImport: true,
          hasImportBaseline: true
        }
      }
    })
    window.api.specialist.installMarketplace = vi.fn().mockResolvedValue({
      status: 'installed',
      specialist: { id: 'example-specialist' }
    })

    await act(async () => {
      root.render(
        <SpecialistMarketplace
          view={{
            kind: 'marketplace-release',
            sourceId: 'github-example',
            id: 'example-specialist',
            version: '2.0.0',
            installedVersion: '1.0.0',
            updateAvailable: true
          }}
          onNavigate={onNavigate}
        />
      )
    })
    await act(async () => {
      fireEvent.click(
        Array.from(container.querySelectorAll('button')).find((button) =>
          button.textContent?.includes('Update Specialist')
        )!
      )
    })
    expect(window.api.specialist.installMarketplace).not.toHaveBeenCalled()
    expect(container.textContent).toContain('Package verified')
    expect(container.textContent).toContain('Resolve the items below')
    expect(container.textContent).toContain('Update from v1.0.0 to v2.0.0')
    expect(container.textContent).toContain('Local changes')
    expect(container.textContent).toContain('Back to specialists')
    await act(async () => {
      fireEvent.click(
        Array.from(container.querySelectorAll('button')).find((button) =>
          button.textContent?.includes('Replace local changes')
        )!
      )
    })
    expect(window.api.specialist.installMarketplace).toHaveBeenCalledWith({
      candidateToken: 'update-candidate',
      confirmOverwrite: true,
      skillConflictResolutions: []
    })
    // A Specialist install can add its bundled Skills. The library must refresh even when it has
    // already loaded once, otherwise those Skills still look uninstalled.
    expect(loadSkills).toHaveBeenCalledWith(true)
    expect(onNavigate).toHaveBeenCalledWith({ kind: 'list' })
  })

  it('discards a prepared candidate when capability selections change', async () => {
    const releaseWithSkill = {
      ...release,
      defaultSkillIds: ['analysis-skill'],
      skills: [
        {
          id: 'analysis-skill',
          displayName: 'Analysis Skill',
          description: 'Analyzes research evidence.'
        }
      ]
    }
    window.api.specialist.getMarketplaceRelease = vi.fn().mockResolvedValue(releaseWithSkill)
    window.api.specialist.prepareMarketplaceInstall = vi
      .fn()
      .mockResolvedValueOnce({
        release: releaseWithSkill,
        package: {
          candidateToken: 'stale-candidate',
          diagnostics: [],
          installable: true,
          overwrite: {
            id: 'example-specialist',
            target: 'custom',
            currentVersion: '1.0.0',
            incomingVersion: '2.0.0',
            modifiedSinceImport: true,
            hasImportBaseline: true
          }
        }
      })
      .mockResolvedValueOnce({
        release: releaseWithSkill,
        package: { candidateToken: 'fresh-candidate', diagnostics: [], installable: true }
      })
    window.api.specialist.installMarketplace = vi.fn().mockResolvedValue({
      status: 'installed',
      specialist: { id: 'example-specialist' }
    })

    await act(async () => {
      root.render(
        <SpecialistMarketplace
          view={{
            kind: 'marketplace-release',
            sourceId: 'github-example',
            id: 'example-specialist',
            version: '2.0.0'
          }}
          onNavigate={vi.fn()}
        />
      )
    })
    await act(async () => {
      fireEvent.click(
        Array.from(container.querySelectorAll('button')).find((button) =>
          button.textContent?.includes('Install Specialist')
        )!
      )
    })
    expect(container.textContent).toContain('Replace local changes')

    fireEvent.click(
      Array.from(container.querySelectorAll('button')).find((button) =>
        button.textContent?.includes('Skills')
      )!
    )
    fireEvent.click(container.querySelector<HTMLInputElement>('input[type="checkbox"]')!)

    expect(window.api.specialist.cancelMarketplaceCandidate).toHaveBeenCalledWith({
      candidateToken: 'stale-candidate'
    })
    expect(container.textContent).not.toContain('Replace local changes')

    await act(async () => {
      fireEvent.click(
        Array.from(container.querySelectorAll('button')).find((button) =>
          button.textContent?.includes('Install Specialist')
        )!
      )
    })

    expect(window.api.specialist.prepareMarketplaceInstall).toHaveBeenNthCalledWith(1, {
      sourceId: 'github-example',
      specialistId: 'example-specialist',
      version: '2.0.0',
      selectedSkillIds: ['analysis-skill'],
      selectedConnectorIds: []
    })
    expect(window.api.specialist.prepareMarketplaceInstall).toHaveBeenNthCalledWith(2, {
      sourceId: 'github-example',
      specialistId: 'example-specialist',
      version: '2.0.0',
      selectedSkillIds: [],
      selectedConnectorIds: []
    })
    expect(window.api.specialist.installMarketplace).toHaveBeenCalledWith({
      candidateToken: 'fresh-candidate',
      skillConflictResolutions: []
    })
  })

  it('does not present a provenance-pending installation as fully complete', async () => {
    const onNavigate = vi.fn()
    window.api.specialist.getMarketplaceRelease = vi.fn().mockResolvedValue(release)
    window.api.specialist.prepareMarketplaceInstall = vi.fn().mockResolvedValue({
      release,
      package: { candidateToken: 'pending-provenance', diagnostics: [], installable: true }
    })
    window.api.specialist.installMarketplace = vi.fn().mockResolvedValue({
      status: 'installed',
      specialist: { id: 'example-specialist' },
      provenanceLinked: false
    })

    await act(async () => {
      root.render(
        <SpecialistMarketplace
          view={{
            kind: 'marketplace-release',
            sourceId: 'github-example',
            id: 'example-specialist',
            version: '2.0.0'
          }}
          onNavigate={onNavigate}
        />
      )
    })
    await act(async () => {
      fireEvent.click(
        Array.from(container.querySelectorAll('button')).find((button) =>
          button.textContent?.includes('Install Specialist')
        )!
      )
    })

    expect(onNavigate).not.toHaveBeenCalled()
    expect(container.textContent).toContain(
      'This Specialist was installed, but Soma Cloud status is still being recovered.'
    )
    expect(container.textContent).not.toContain('Package verified')
    fireEvent.click(
      Array.from(container.querySelectorAll('button')).find((button) =>
        button.textContent?.includes('Back to specialists')
      )!
    )
    expect(onNavigate).toHaveBeenCalledWith({ kind: 'list' })

    await act(async () => {
      root.render(
        <SpecialistMarketplace
          view={{
            kind: 'marketplace-release',
            sourceId: 'github-example',
            id: 'another-specialist',
            version: '1.0.0'
          }}
          onNavigate={onNavigate}
        />
      )
      await Promise.resolve()
    })
    expect(container.textContent).not.toContain('Soma Cloud status is still being recovered.')
  })

  it('requires a fresh download after an installation attempt consumes its candidate', async () => {
    window.api.specialist.getMarketplaceRelease = vi.fn().mockResolvedValue(release)
    window.api.specialist.prepareMarketplaceInstall = vi.fn().mockResolvedValue({
      release,
      package: { candidateToken: 'consumed-candidate', diagnostics: [], installable: true }
    })
    window.api.specialist.installMarketplace = vi.fn().mockResolvedValue({
      status: 'failed',
      code: 'commit-failed'
    })

    await act(async () => {
      root.render(
        <SpecialistMarketplace
          view={{
            kind: 'marketplace-release',
            sourceId: 'github-example',
            id: 'example-specialist',
            version: '2.0.0'
          }}
          onNavigate={vi.fn()}
        />
      )
    })
    await act(async () => {
      fireEvent.click(
        Array.from(container.querySelectorAll('button')).find((button) =>
          button.textContent?.includes('Install Specialist')
        )!
      )
    })

    expect(container.textContent).toContain(
      'Installation failed and the previous data was restored. Preview the ZIP again before retrying.'
    )
    expect(container.textContent).toContain('Preview again')
    expect(container.textContent).not.toContain('Package verified')
    expect(container.textContent).toContain('Install Specialist')
    expect(window.api.specialist.cancelMarketplaceCandidate).toHaveBeenCalledWith({
      candidateToken: 'consumed-candidate'
    })
  })

  it('shows streamed package download progress while preparing an install', async () => {
    const prepared =
      deferred<Awaited<ReturnType<typeof window.api.specialist.prepareMarketplaceInstall>>>()
    let reportProgress:
      Parameters<typeof window.api.specialist.onMarketplaceDownloadProgress>[0] | undefined
    window.api.specialist.getMarketplaceRelease = vi.fn().mockResolvedValue(release)
    window.api.specialist.onMarketplaceDownloadProgress = vi.fn((listener) => {
      reportProgress = listener
      return vi.fn()
    })
    window.api.specialist.prepareMarketplaceInstall = vi.fn().mockReturnValue(prepared.promise)
    window.api.specialist.installMarketplace = vi.fn().mockResolvedValue({
      status: 'installed',
      specialist: { id: 'example-specialist' },
      provenanceLinked: true
    })

    await act(async () => {
      root.render(
        <SpecialistMarketplace
          view={{
            kind: 'marketplace-release',
            sourceId: 'github-example',
            id: 'example-specialist',
            version: '2.0.0'
          }}
          onNavigate={vi.fn()}
        />
      )
    })
    await act(async () => {
      fireEvent.click(
        Array.from(container.querySelectorAll('button')).find((button) =>
          button.textContent?.includes('Install Specialist')
        )!
      )
      await Promise.resolve()
    })

    const progress = container.querySelector('[role="progressbar"]')
    expect(progress?.getAttribute('data-indeterminate')).toBe('true')

    await act(async () => {
      reportProgress?.({
        sourceId: 'github-example',
        specialistId: 'example-specialist',
        version: '2.0.0',
        transferred: 50,
        total: 100,
        percent: 50
      })
    })
    expect(progress?.getAttribute('aria-valuenow')).toBe('50')
    expect(container.textContent).toContain('50 B / 100 B · 50%')

    await act(async () => {
      prepared.resolve({
        release,
        package: { candidateToken: 'candidate', diagnostics: [], installable: true }
      })
      await prepared.promise
    })
    expect(container.querySelector('[role="progressbar"]')).toBeNull()
    expect(window.api.specialist.installMarketplace).toHaveBeenCalledWith({
      candidateToken: 'candidate',
      skillConflictResolutions: []
    })
  })

  it('shows the specific package validation reason and blocks installation', async () => {
    window.api.specialist.getMarketplaceRelease = vi.fn().mockResolvedValue(release)
    window.api.specialist.prepareMarketplaceInstall = vi.fn().mockResolvedValue({
      release,
      package: {
        candidateToken: 'invalid-package-candidate',
        diagnostics: [
          {
            severity: 'error',
            code: 'specialist.description-invalid',
            message: 'Description must be 1000 characters or fewer.',
            path: 'specialist.json'
          }
        ],
        installable: false
      }
    })

    await act(async () => {
      root.render(
        <SpecialistMarketplace
          view={{
            kind: 'marketplace-release',
            sourceId: 'github-example',
            id: 'example-specialist',
            version: '2.0.0'
          }}
          onNavigate={vi.fn()}
        />
      )
    })
    await act(async () => {
      fireEvent.click(
        Array.from(container.querySelectorAll('button')).find((button) =>
          button.textContent?.includes('Install Specialist')
        )!
      )
    })

    expect(container.textContent).toContain('Invalid description')
    expect(container.textContent).toContain(
      'The description must be a non-empty string within the length limit.'
    )
    expect(container.textContent).not.toContain('specialist.description-invalid')
    expect(container.textContent).not.toContain('Package verified')
    expect(
      Array.from(container.querySelectorAll('button')).find((button) =>
        button.textContent?.includes('Continue installation')
      )?.disabled
    ).toBe(true)
  })
})
