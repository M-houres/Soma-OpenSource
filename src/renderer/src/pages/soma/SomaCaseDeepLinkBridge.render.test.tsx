// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { SomaCaseDeepLinkEvent } from '../../../../shared/soma-case-deep-link'
import { setSomaCaseStoreClientEnabledForTests } from './soma-case-store-gate'
import { useSomaCaseDeepLinkStore } from './soma-case-deep-link-store'

const navigation = vi.hoisted(() => ({
  goHome: vi.fn(),
  setPage: vi.fn()
}))

vi.mock('@/stores/navigation-store', () => ({
  useNavigationStore: {
    getState: () => ({ goHome: navigation.goHome })
  }
}))

vi.mock('./soma-navigation-store', () => ({
  useSomaNavigationStore: {
    getState: () => ({ setPage: navigation.setPage })
  }
}))

const { SomaCaseDeepLinkBridge } = await import('./SomaCaseDeepLinkBridge')

describe('SomaCaseDeepLinkBridge', () => {
  let container: HTMLDivElement
  let root: Root
  let listener: ((event: SomaCaseDeepLinkEvent) => void) | undefined
  let removeListener: ReturnType<typeof vi.fn>
  let onDeepLink: ReturnType<typeof vi.fn>
  let reportDeepLinksReady: ReturnType<typeof vi.fn>
  let getPublicConfig: ReturnType<typeof vi.fn>

  beforeEach(() => {
    setSomaCaseStoreClientEnabledForTests(true)
    useSomaCaseDeepLinkStore.getState().resetForTests()
    navigation.goHome.mockClear()
    navigation.setPage.mockClear()
    listener = undefined
    removeListener = vi.fn()
    onDeepLink = vi.fn((next: (event: SomaCaseDeepLinkEvent) => void) => {
      listener = next
      return removeListener
    })
    reportDeepLinksReady = vi.fn()
    getPublicConfig = vi.fn(async () => ({ features: { caseStore: false } }))
    window.api = {
      somaCases: { onDeepLink, reportDeepLinksReady },
      somaCommerce: { getPublicConfig }
    } as unknown as typeof window.api
  })

  afterEach(async () => {
    await act(async () => root.unmount())
    container.remove()
    vi.restoreAllMocks()
  })

  const mount = async (): Promise<void> => {
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    await act(async () => root.render(<SomaCaseDeepLinkBridge />))
  }

  it('subscribes before acknowledging renderer readiness', async () => {
    await mount()

    expect(onDeepLink).toHaveBeenCalledTimes(1)
    expect(reportDeepLinksReady).toHaveBeenCalledTimes(1)
    expect(onDeepLink.mock.invocationCallOrder[0]).toBeLessThan(
      reportDeepLinksReady.mock.invocationCallOrder[0]!
    )
  })

  it('queues a canonical link only when the public flag enables the store', async () => {
    await mount()
    getPublicConfig.mockResolvedValue({ features: { caseStore: true } })

    await act(async () => {
      listener?.({
        caseId: 'geo-verified-001',
        version: '1.2.0',
        url: 'soma://case/geo-verified-001?version=1.2.0'
      })
      await Promise.resolve()
      await Promise.resolve()
    })

    expect(useSomaCaseDeepLinkStore.getState().pending).toEqual([
      {
        caseId: 'geo-verified-001',
        version: '1.2.0',
        url: 'soma://case/geo-verified-001?version=1.2.0',
        requestId: 1
      }
    ])
    expect(navigation.setPage).toHaveBeenCalledWith('cases')
    expect(navigation.goHome).toHaveBeenCalledWith('user')
  })

  it('drops a valid link when the case store is hidden', async () => {
    await mount()

    await act(async () => {
      listener?.({
        caseId: 'geo-verified-001',
        version: '1.2.0',
        url: 'soma://case/geo-verified-001?version=1.2.0'
      })
      await Promise.resolve()
      await Promise.resolve()
    })

    expect(useSomaCaseDeepLinkStore.getState().pending).toEqual([])
    expect(navigation.setPage).not.toHaveBeenCalled()
    expect(navigation.goHome).not.toHaveBeenCalled()
  })

  it('ignores malformed links and payloads that disagree with their URL', async () => {
    await mount()

    act(() =>
      listener?.({
        caseId: 'geo-verified-001',
        version: '1.2.0',
        url: 'soma://case/geo-verified-001?version=latest'
      })
    )
    act(() =>
      listener?.({
        caseId: 'geo-other',
        version: '1.2.0',
        url: 'soma://case/geo-verified-001?version=1.2.0'
      })
    )

    expect(useSomaCaseDeepLinkStore.getState().pending).toEqual([])
    expect(navigation.setPage).not.toHaveBeenCalled()
    expect(navigation.goHome).not.toHaveBeenCalled()
  })

  it('removes the main-process listener on unmount', async () => {
    await mount()
    await act(async () => root.unmount())

    expect(removeListener).toHaveBeenCalledTimes(1)
    container.remove()
  })
})
