// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { setI18nLocale, prepareI18nLocale } = vi.hoisted(() => ({
  setI18nLocale: vi.fn(),
  prepareI18nLocale: vi.fn()
}))

vi.mock('@/i18n', () => ({ setI18nLocale, prepareI18nLocale }))

import { startLocalePreferenceSync, useLocaleStore } from './locale-store'

type Snapshot = { preference: 'system' | 'en' | 'zh-Hans'; locale: 'en' | 'zh-Hans' }

describe('locale store desktop synchronization', () => {
  let changed: ((snapshot: Snapshot) => void) | undefined
  const initialize = vi.fn()
  const setPreference = vi.fn()
  const unsubscribe = vi.fn()

  beforeEach(() => {
    localStorage.clear()
    setI18nLocale.mockClear()
    prepareI18nLocale.mockReset()
    initialize.mockReset()
    setPreference.mockReset()
    unsubscribe.mockClear()
    changed = undefined
    ;(window as unknown as { api: unknown }).api = {
      locale: {
        initialize,
        setPreference,
        onChanged: (listener: typeof changed) => {
          changed = listener
          return unsubscribe
        }
      }
    }
    useLocaleStore.setState({ preference: 'system', locale: 'en' })
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('retains the current language and skips persistence when a catalog fails, then permits retry', async () => {
    prepareI18nLocale.mockRejectedValueOnce(new Error('chunk unavailable'))
    useLocaleStore.getState().setPreference('zh-Hans')
    await vi.waitFor(() => expect(useLocaleStore.getState().saveFailed).toBe(true))
    expect(useLocaleStore.getState().locale).toBe('en')
    expect(setPreference).not.toHaveBeenCalled()
    expect(localStorage.getItem('open-science-language')).not.toBe('zh-Hans')
    setPreference.mockResolvedValue({ preference: 'zh-Hans', locale: 'zh-Hans' })
    useLocaleStore.getState().setPreference('zh-Hans')
    await vi.waitFor(() => expect(useLocaleStore.getState().locale).toBe('zh-Hans'))
    expect(setPreference).toHaveBeenCalledTimes(1)
  })

  it('ignores late catalog completion after a newer broadcast or unsubscribe', async () => {
    initialize.mockReturnValue(new Promise(() => {}))
    const stop = startLocalePreferenceSync()
    let finish!: () => void
    prepareI18nLocale.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve
        })
    )
    changed?.({ preference: 'zh-Hans', locale: 'zh-Hans' })
    changed?.({ preference: 'system', locale: 'en' })
    finish()
    await Promise.resolve()
    expect(useLocaleStore.getState().locale).toBe('en')
    prepareI18nLocale.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve
        })
    )
    changed?.({ preference: 'zh-Hans', locale: 'zh-Hans' })
    stop()
    finish()
    await Promise.resolve()
    expect(useLocaleStore.getState().locale).toBe('en')
  })

  it('lets a newer browser storage event supersede a pending local catalog load', async () => {
    ;(window as unknown as { api: unknown }).api = {}
    let finish!: () => void
    prepareI18nLocale.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve
        })
    )
    const stop = startLocalePreferenceSync()
    useLocaleStore.getState().setPreference('zh-Hans')
    localStorage.setItem('open-science-language', 'en')
    window.dispatchEvent(
      Object.defineProperty(
        new StorageEvent('storage', {
          key: 'open-science-language'
        }),
        'storageArea',
        { value: localStorage }
      )
    )
    finish()
    await Promise.resolve()
    expect(useLocaleStore.getState().locale).toBe('en')
    expect(localStorage.getItem('open-science-language')).toBe('en')
    stop()
  })

  it('loads the persisted main preference and refreshes the renderer cache', async () => {
    initialize.mockResolvedValue({ preference: 'zh-Hans', locale: 'zh-Hans' })

    const stop = startLocalePreferenceSync()

    expect(initialize).toHaveBeenCalledWith({ cachedPreference: 'system' })
    await vi.waitFor(() => expect(useLocaleStore.getState().locale).toBe('zh-Hans'))
    expect(document.documentElement.lang).toBe('zh-Hans')
    expect(localStorage.getItem('open-science-language')).toBe('zh-Hans')

    changed?.({ preference: 'zh-Hans', locale: 'zh-Hans' })
    expect(localStorage.getItem('open-science-language')).toBe('zh-Hans')

    stop()
    expect(unsubscribe).toHaveBeenCalledOnce()
  })

  it('updates the renderer immediately while synchronizing an explicit choice', () => {
    initialize.mockResolvedValue({ preference: 'system', locale: 'en' })
    setPreference.mockResolvedValue({ preference: 'zh-Hans', locale: 'zh-Hans' })

    useLocaleStore.getState().setPreference('zh-Hans')

    expect(useLocaleStore.getState()).toMatchObject({
      preference: 'zh-Hans',
      locale: 'zh-Hans'
    })
    expect(localStorage.getItem('open-science-language')).toBe('zh-Hans')
    expect(setPreference).toHaveBeenCalledWith({ preference: 'zh-Hans' })
  })

  it('ignores a stale startup reply after the user chooses another locale', async () => {
    let resolveStartup: ((snapshot: Snapshot) => void) | undefined
    initialize.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveStartup = resolve
        })
    )
    setPreference.mockResolvedValue({ preference: 'zh-Hans', locale: 'zh-Hans' })

    const stop = startLocalePreferenceSync()
    useLocaleStore.getState().setPreference('zh-Hans')
    resolveStartup?.({ preference: 'system', locale: 'en' })
    await Promise.resolve()

    expect(useLocaleStore.getState()).toMatchObject({
      preference: 'zh-Hans',
      locale: 'zh-Hans'
    })
    stop()
  })
})
