// @vitest-environment jsdom
import { waitFor } from '@testing-library/react'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { initI18n } from '@/i18n'

import type { SomaCommerceAnnouncement } from '../../../../shared/soma-commerce'

import { SomaAnnouncementsDialog } from './SomaAnnouncementsDialog'

const announcement = (
  overrides: Partial<SomaCommerceAnnouncement> = {}
): SomaCommerceAnnouncement => ({
  id: '11111111-1111-4111-8111-111111111111',
  title: '服务升级公告',
  message: '本周六凌晨将进行短时维护。',
  level: 'warning',
  startsAt: '2026-11-01T00:00:00.000Z',
  endsAt: null,
  dismissible: true,
  linkUrl: null,
  audience: 'authenticated',
  newUserWindowDays: 7,
  dismissed: false,
  createdAt: '2026-11-01T00:00:00.000Z',
  ...overrides
})

const firstAnnouncement = announcement()
const secondAnnouncement = announcement({
  id: '22222222-2222-4222-8222-222222222222',
  title: '新功能公告',
  message: '科研技能库现已支持分组浏览。',
  level: 'info'
})

let container: HTMLDivElement
let root: Root
let onOpenChange: (open: boolean) => void

const render = async (options: {
  open?: boolean
  authenticated?: boolean
  autoPopupSuppressed?: boolean
}): Promise<void> => {
  await act(async () =>
    root.render(
      <SomaAnnouncementsDialog
        open={options.open ?? false}
        authenticated={options.authenticated ?? true}
        autoPopupSuppressed={options.autoPopupSuppressed ?? false}
        onOpenChange={onOpenChange}
      />
    )
  )
}

const popup = (): Element | null =>
  document.querySelector('[data-testid="soma-announcement-popup"]')

const popupCloseButton = (): HTMLButtonElement | null =>
  document.querySelector<HTMLButtonElement>('[data-testid="soma-announcement-popup-close"]')

describe('SomaAnnouncementsDialog', () => {
  beforeEach(() => {
    initI18n('zh-Hans')
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    onOpenChange = vi.fn()
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(async () => {
    await act(async () => root.unmount())
    document.body.innerHTML = ''
    vi.restoreAllMocks()
  })

  it('shows one undismissed announcement at a time', async () => {
    const listAnnouncements = vi.fn().mockResolvedValue([firstAnnouncement, secondAnnouncement])
    window.api = {
      somaCommerce: {
        getAnnouncementVersion: vi.fn().mockResolvedValue({ version: 'version-1' }),
        listAnnouncements,
        dismissAnnouncement: vi.fn()
      }
    } as unknown as typeof window.api

    await render({})
    await waitFor(() => expect(popup()?.textContent).toContain(firstAnnouncement.title))

    expect(popup()?.textContent).toContain(firstAnnouncement.message)
    expect(popup()?.textContent).not.toContain(secondAnnouncement.title)
    expect(listAnnouncements).toHaveBeenCalledOnce()
  })

  it('dismisses the current announcement and automatically advances to the next', async () => {
    const dismissAnnouncement = vi
      .fn()
      .mockResolvedValue({ dismissed: true, alreadyDismissed: false })
    window.api = {
      somaCommerce: {
        getAnnouncementVersion: vi.fn().mockResolvedValue({ version: 'version-1' }),
        listAnnouncements: vi.fn().mockResolvedValue([firstAnnouncement, secondAnnouncement]),
        dismissAnnouncement
      }
    } as unknown as typeof window.api

    await render({})
    await waitFor(() => expect(popup()?.textContent).toContain(firstAnnouncement.title))

    await act(async () => popupCloseButton()?.click())

    await waitFor(() => expect(popup()?.textContent).toContain(secondAnnouncement.title))
    expect(popup()?.textContent).not.toContain(firstAnnouncement.message)
    expect(dismissAnnouncement).toHaveBeenCalledExactlyOnceWith(firstAnnouncement.id)
  })

  it('keeps the announcement visible and reports an error when dismissal fails', async () => {
    window.api = {
      somaCommerce: {
        getAnnouncementVersion: vi.fn().mockResolvedValue({ version: 'version-1' }),
        listAnnouncements: vi.fn().mockResolvedValue([firstAnnouncement]),
        dismissAnnouncement: vi.fn().mockRejectedValue(new Error('save failed'))
      }
    } as unknown as typeof window.api

    await render({})
    await waitFor(() => expect(popup()?.textContent).toContain(firstAnnouncement.title))

    await act(async () => popupCloseButton()?.click())

    await waitFor(() => expect(document.body.textContent).toContain('公告关闭状态保存失败，请重试'))
    expect(popup()?.textContent).toContain(firstAnnouncement.title)
  })

  it('does not fetch the announcement list again when the version is unchanged', async () => {
    const getAnnouncementVersion = vi.fn().mockResolvedValue({ version: 'version-1' })
    const listAnnouncements = vi.fn().mockResolvedValue([firstAnnouncement])
    window.api = {
      somaCommerce: {
        getAnnouncementVersion,
        listAnnouncements,
        dismissAnnouncement: vi.fn()
      }
    } as unknown as typeof window.api

    await render({})
    await waitFor(() => expect(listAnnouncements).toHaveBeenCalledOnce())

    await act(async () => window.dispatchEvent(new Event('focus')))

    await waitFor(() => expect(getAnnouncementVersion).toHaveBeenCalledTimes(2))
    expect(listAnnouncements).toHaveBeenCalledOnce()
  })

  it('ignores an in-flight refresh that finishes after an announcement is closed', async () => {
    let resolveRefresh!: (items: SomaCommerceAnnouncement[]) => void
    const pendingRefresh = new Promise<SomaCommerceAnnouncement[]>((resolve) => {
      resolveRefresh = resolve
    })
    const getAnnouncementVersion = vi
      .fn()
      .mockResolvedValueOnce({ version: 'version-1' })
      .mockResolvedValueOnce({ version: 'version-2' })
    const listAnnouncements = vi
      .fn()
      .mockResolvedValueOnce([firstAnnouncement, secondAnnouncement])
      .mockReturnValueOnce(pendingRefresh)
    window.api = {
      somaCommerce: {
        getAnnouncementVersion,
        listAnnouncements,
        dismissAnnouncement: vi.fn().mockResolvedValue({ dismissed: true, alreadyDismissed: false })
      }
    } as unknown as typeof window.api

    await render({})
    await waitFor(() => expect(popup()?.textContent).toContain(firstAnnouncement.title))

    await act(async () => window.dispatchEvent(new Event('focus')))
    await waitFor(() => expect(listAnnouncements).toHaveBeenCalledTimes(2))
    await act(async () => popupCloseButton()?.click())
    await waitFor(() => expect(popup()?.textContent).toContain(secondAnnouncement.title))

    await act(async () => {
      resolveRefresh([firstAnnouncement, secondAnnouncement])
      await pendingRefresh
    })

    expect(popup()?.textContent).toContain(secondAnnouncement.title)
    expect(popup()?.textContent).not.toContain(firstAnnouncement.message)
  })

  it('suppresses automatic popups while the announcement board is open', async () => {
    window.api = {
      somaCommerce: {
        getAnnouncementVersion: vi.fn().mockResolvedValue({ version: 'version-1' }),
        listAnnouncements: vi.fn().mockResolvedValue([firstAnnouncement, secondAnnouncement]),
        dismissAnnouncement: vi.fn()
      }
    } as unknown as typeof window.api

    await render({ open: true })
    await waitFor(() => expect(document.body.textContent).toContain(secondAnnouncement.message))

    expect(popup()).toBeNull()
    expect(document.querySelector('[data-testid="soma-announcements-board"]')).not.toBeNull()
  })

  it('waits for authentication before loading announcements', async () => {
    const listAnnouncements = vi.fn().mockResolvedValue([firstAnnouncement])
    window.api = {
      somaCommerce: {
        getAnnouncementVersion: vi.fn().mockResolvedValue({ version: 'version-1' }),
        listAnnouncements,
        dismissAnnouncement: vi.fn()
      }
    } as unknown as typeof window.api

    await render({ authenticated: false })
    await act(async () => undefined)
    expect(listAnnouncements).not.toHaveBeenCalled()
    expect(popup()).toBeNull()

    await render({ authenticated: true })
    await waitFor(() => expect(popup()?.textContent).toContain(firstAnnouncement.title))
  })

  it('never renders an unsafe announcement link', async () => {
    window.api = {
      somaCommerce: {
        getAnnouncementVersion: vi.fn().mockResolvedValue({ version: 'version-1' }),
        listAnnouncements: vi
          .fn()
          .mockResolvedValue([{ ...firstAnnouncement, linkUrl: 'javascript:alert(1)' }]),
        dismissAnnouncement: vi.fn()
      }
    } as unknown as typeof window.api

    await render({})
    await waitFor(() => expect(popup()?.textContent).toContain(firstAnnouncement.title))
    expect(document.querySelector('a')).toBeNull()
  })
})
