// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { i18next } from '@/i18n'
import { useLocaleStore } from '@/stores/locale-store'
import { useThemeStore } from '@/stores/theme-store'
import { useUpdateStore } from '@/stores/update-store'
import { AppVersionSection } from './AppVersionSection'

vi.mock('@/assets/logo.png', () => ({ default: 'logo.png' }))
vi.mock('@/assets/logo-dark.png', () => ({ default: 'logo-dark.png' }))

let container: HTMLDivElement
let root: Root

beforeEach(() => {
  useLocaleStore.setState({ preference: 'system', locale: 'en' })
  useThemeStore.getState().setPreference('light')
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)

  useUpdateStore.setState({
    appInfo: {
      name: 'Soma',
      version: '0.2.0',
      copyright: '© 2026 Soma'
    },
    status: { state: 'up-to-date', current: '0.2.0', latest: '0.2.0' }
  })
})

afterEach(async () => {
  act(() => root.unmount())
  container.remove()
  useLocaleStore.setState({ preference: 'system', locale: 'en' })
  await i18next.changeLanguage('en')
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('AppVersionSection', () => {
  it('shows the app name, version, and copyright', () => {
    act(() => {
      root.render(<AppVersionSection />)
    })

    expect(container.textContent).toContain('Soma')
    expect(container.textContent).toContain('v0.2.0')
    expect(container.textContent).toContain('© 2026 Soma')
  })

  it('links help and release history to the canonical external resources', () => {
    act(() => {
      root.render(<AppVersionSection />)
    })

    const links = Array.from(container.querySelectorAll('a'))
    expect(links).toHaveLength(3)
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      'https://soma.restin.top/docs.html',
      'mailto:1036395054@qq.com?subject=Soma%20AI-generated%20content%20report',
      'https://github.com/M-houres/Soma/releases'
    ])
    expect(links.every((link) => link.target === '_blank' && link.rel === 'noreferrer')).toBe(true)
  })

  it('keeps the customer About surface on Soma-owned destinations', () => {
    act(() => {
      root.render(<AppVersionSection customerFacing />)
    })

    const links = Array.from(container.querySelectorAll('a'))
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      'https://soma.restin.top/docs.html',
      'mailto:1036395054@qq.com?subject=Soma%20AI-generated%20content%20report'
    ])
    expect(container.textContent).not.toContain('Release notes')
  })

  it.each(['en', 'zh-Hans'] as const)(
    'opens the documentation homepage for the active %s locale',
    async (locale) => {
      await act(async () => {
        useLocaleStore.getState().setPreference(locale)
        root.render(<AppVersionSection />)
      })

      const link = container.querySelector<HTMLAnchorElement>(
        '[data-settings-anchor="general.help-center"]'
      )!
      expect(link.href).toBe('https://soma.restin.top/docs.html')
      expect(link.getAttribute('aria-label')).toBe(i18next.t('Open Help Center in your browser'))
      expect(link.target).toBe('_blank')
      expect(link.rel).toBe('noreferrer')
    }
  )

  it('updates the existing help link after a language switch and resolves System through the app', async () => {
    act(() => root.render(<AppVersionSection />))
    const link = container.querySelector<HTMLAnchorElement>(
      '[data-settings-anchor="general.help-center"]'
    )!
    expect(link.href).toBe('https://soma.restin.top/docs.html')

    await act(async () => useLocaleStore.getState().setPreference('zh-Hans'))
    expect(link.href).toBe('https://soma.restin.top/docs.html')

    vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['zh-TW', 'en-US'])
    await act(async () => useLocaleStore.getState().setPreference('system'))
    expect(useLocaleStore.getState().preference).toBe('system')
    expect(link.href).toBe('https://soma.restin.top/docs.html')

    await act(async () => useLocaleStore.getState().setPreference('en'))
    expect(link.href).toBe('https://soma.restin.top/docs.html')
  })

  it('reveals resource details and primary-colored icons on pointer hover or keyboard focus', () => {
    act(() => {
      root.render(<AppVersionSection />)
    })

    const links = Array.from(container.querySelectorAll('a'))
    const icons = Array.from(container.querySelectorAll('[data-slot="about-resource-icon"]'))
    const titles = Array.from(container.querySelectorAll('[data-slot="about-resource-title"]'))
    const descriptions = Array.from(
      container.querySelectorAll('[data-slot="about-resource-description"]')
    )

    expect(links).toHaveLength(3)
    expect(links.every((link) => link.classList.contains('group'))).toBe(true)
    expect(icons).toHaveLength(3)
    expect(
      icons.every(
        (icon) =>
          icon.classList.contains('group-hover:text-primary') &&
          icon.classList.contains('group-focus-visible:text-primary')
      )
    ).toBe(true)
    expect(titles).toHaveLength(3)
    expect(titles.every((title) => !title.classList.contains('translate-y-2.5'))).toBe(true)
    expect(
      titles.every(
        (title) =>
          title.classList.contains('[@media(hover:hover)_and_(pointer:fine)]:translate-y-2.5') &&
          title.classList.contains(
            '[@media(hover:hover)_and_(pointer:fine)]:group-hover:translate-y-0'
          ) &&
          title.classList.contains(
            '[@media(hover:hover)_and_(pointer:fine)]:group-focus-visible:translate-y-0'
          ) &&
          title.classList.contains('[@media(any-pointer:coarse)]:!translate-y-0')
      )
    ).toBe(true)
    expect(descriptions).toHaveLength(3)
    expect(descriptions.every((description) => !description.classList.contains('opacity-0'))).toBe(
      true
    )
    expect(
      descriptions.every(
        (description) =>
          description.classList.contains('[@media(hover:hover)_and_(pointer:fine)]:opacity-0') &&
          description.classList.contains(
            '[@media(hover:hover)_and_(pointer:fine)]:group-hover:opacity-100'
          ) &&
          description.classList.contains(
            '[@media(hover:hover)_and_(pointer:fine)]:group-focus-visible:opacity-100'
          ) &&
          description.classList.contains('[@media(any-pointer:coarse)]:!opacity-100')
      )
    ).toBe(true)
  })

  it('switches the About logo with an explicit app Theme', () => {
    act(() => {
      root.render(<AppVersionSection />)
    })

    expect(container.querySelector('img')?.getAttribute('src')).toBe(
      '/src/renderer/src/assets/app-icon.png'
    )

    act(() => useThemeStore.getState().setPreference('dark'))

    expect(container.querySelector('img')?.getAttribute('src')).toBe(
      '/src/renderer/src/assets/app-icon-dark.png'
    )
  })

  it('switches the About logo when System follows an OS appearance change', () => {
    let systemListener: ((event: { matches: boolean }) => void) | undefined
    vi.stubGlobal(
      'matchMedia',
      vi.fn(() => ({
        matches: false,
        media: '(prefers-color-scheme: dark)',
        addEventListener: (_event: string, listener: (event: { matches: boolean }) => void) => {
          systemListener = listener
        },
        removeEventListener: vi.fn()
      }))
    )

    act(() => {
      useThemeStore.getState().setPreference('system')
      root.render(<AppVersionSection />)
    })
    expect(container.querySelector('img')?.getAttribute('src')).toBe(
      '/src/renderer/src/assets/app-icon.png'
    )

    act(() => systemListener?.({ matches: true }))

    expect(useThemeStore.getState().preference).toBe('system')
    expect(container.querySelector('img')?.getAttribute('src')).toBe(
      '/src/renderer/src/assets/app-icon-dark.png'
    )
  })

  it('shows a concise update error without raw technical text and routes retry to the existing owner', () => {
    const check = vi.fn(async () => {})
    useUpdateStore.setState({
      status: { state: 'error', current: '0.2.0', error: 'net::ERR_NAME_NOT_RESOLVED' },
      check
    })
    act(() => root.render(<AppVersionSection />))
    expect(container.querySelector('[role="alert"]')?.textContent).toContain('Update check failed')
    expect(container.querySelector('[role="alert"]')?.textContent).not.toContain(
      'net::ERR_NAME_NOT_RESOLVED'
    )
    const button = Array.from(container.querySelectorAll('button')).find((element) =>
      /check now/i.test(element.textContent ?? '')
    )!
    act(() => button.click())
    expect(check).toHaveBeenCalledOnce()
  })

  it('shows Microsoft Store ownership and hides the direct installer controls', () => {
    useUpdateStore.setState({
      status: {
        state: 'up-to-date',
        current: '0.2.0',
        managedByStore: true
      }
    })

    act(() => root.render(<AppVersionSection />))

    expect(container.textContent).toContain('Updates are managed by Microsoft Store')
    expect(
      Array.from(container.querySelectorAll('button')).some((element) =>
        /check now/i.test(element.textContent ?? '')
      )
    ).toBe(false)
  })

  it('shows an update action when a new version is available', () => {
    useUpdateStore.setState({
      status: { state: 'available', current: '0.2.0', latest: '0.3.0', notes: 'n' }
    })

    act(() => {
      root.render(<AppVersionSection />)
    })

    const button = Array.from(container.querySelectorAll('button')).find((element) =>
      /update to 0\.3\.0/i.test(element.textContent ?? '')
    )

    expect(button).toBeDefined()
  })

  it('keeps the update action reachable after a download failure', () => {
    useUpdateStore.setState({
      status: {
        state: 'error',
        current: '0.2.0',
        latest: '0.3.0',
        error: 'net::ERR_CONNECTION_RESET'
      }
    })

    act(() => {
      root.render(<AppVersionSection />)
    })

    const button = Array.from(container.querySelectorAll('button')).find((element) =>
      /update to 0\.3\.0/i.test(element.textContent ?? '')
    )
    expect(button).toBeDefined()
  })

  it.each([
    ['restart', 'Restart to update'],
    ['installer', 'Update downloaded — open the installer to finish']
  ] as const)('shows the ready instruction for the %s apply strategy', (applyKind, message) => {
    useUpdateStore.setState({
      status: { state: 'ready', current: '0.2.0', latest: '0.3.0', applyKind }
    })

    act(() => {
      root.render(<AppVersionSection />)
    })

    expect(container.textContent).toContain(message)
  })

  it('gives the ready update button an action label instead of a download label', () => {
    useUpdateStore.setState({
      status: { state: 'ready', current: '0.2.0', latest: '0.3.0', applyKind: 'restart' }
    })

    act(() => {
      root.render(<AppVersionSection />)
    })

    const button = Array.from(container.querySelectorAll('button')).find((element) =>
      /restart to update/i.test(element.textContent ?? '')
    )
    expect(button).toBeDefined()
    expect(button?.querySelector('svg.lucide-refresh-cw')).not.toBeNull()
  })

  it.each([
    ['downloading', true],
    ['ready', false]
  ] as const)('sets check availability while the update is %s', (state, disabled) => {
    useUpdateStore.setState({
      status: { state, current: '0.2.0', latest: '0.3.0' }
    })

    act(() => {
      root.render(<AppVersionSection />)
    })

    const checkButton = Array.from(container.querySelectorAll('button')).find((element) =>
      /check now/i.test(element.textContent ?? '')
    )
    expect(checkButton?.disabled).toBe(disabled)
  })
})

it('shows a concise rejected update action while preserving the ready installer action', () => {
  useUpdateStore.setState({
    status: { state: 'ready', current: '0.2.0', latest: '0.3.0', error: 'IPC unavailable' }
  })
  act(() => root.render(<AppVersionSection />))
  expect(container.querySelector('[role="alert"]')?.textContent).toContain('Update check failed')
  expect(container.querySelector('[role="alert"]')?.textContent).not.toContain('IPC unavailable')
  expect(useUpdateStore.getState().status.state).toBe('ready')
})
