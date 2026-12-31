import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, describe, expect, it, vi } from 'vitest'

import { SettingsRepository } from '../settings/repository'
import { LocalePreferenceOwner } from './owner'
import { translateNativeMessage } from './main-process-messages'

const roots: string[] = []

const createRepository = async (): Promise<SettingsRepository> => {
  const root = await mkdtemp(join(tmpdir(), 'locale-preference-owner-'))
  roots.push(root)
  return new SettingsRepository(root)
}

afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })))
})

describe('LocalePreferenceOwner', () => {
  it('creates isolated native i18next instances with CLDR plurals and English fallback', async () => {
    const messages =
      (await import('./main-process-messages')) as typeof import('./main-process-messages') & {
        createNativeI18n?: (locale: 'en' | 'zh-Hans') => {
          t: (key: string, options?: Record<string, string | number>) => string
        }
      }

    expect(messages.createNativeI18n).toBeTypeOf('function')
    if (!messages.createNativeI18n) return

    const english = messages.createNativeI18n('en')
    const simplifiedChinese = messages.createNativeI18n('zh-Hans')
    const key = '{{count}} notebooks already exist in the chosen directory.'
    const options = (count: number): { count: number; defaultValue_one: string } => ({
      count,
      defaultValue_one: '{{count}} notebook already exists in the chosen directory.'
    })

    expect(english).not.toBe(simplifiedChinese)
    expect([1, 2].map((count) => english.t(key, options(count)))).toEqual([
      '1 notebook already exists in the chosen directory.',
      '2 notebooks already exist in the chosen directory.'
    ])
    expect([1, 2].map((count) => simplifiedChinese.t(key, options(count)))).toEqual([
      '所选目录中已存在 1 个 Notebook。',
      '所选目录中已存在 2 个 Notebook。'
    ])
    expect(
      simplifiedChinese.t('Missing native translation for {{name}}.', { name: 'Ada' })
    ).toBe('Missing native translation for Ada.')
  })

  it('persists a changed preference and notifies consumers only after commit', async () => {
    const repository = await createRepository()
    const owner = new LocalePreferenceOwner(['zh-TW', 'en-US'], repository)
    const listener = vi.fn()
    owner.subscribe(listener)

    expect(owner.snapshot()).toEqual({ preference: 'system', locale: 'zh-Hans' })
    await expect(owner.setPreference('zh-Hans')).resolves.toEqual({
      preference: 'zh-Hans',
      locale: 'zh-Hans'
    })
    await expect(repository.getSettings()).resolves.toMatchObject({
      localePreference: 'zh-Hans'
    })
    expect(listener).toHaveBeenCalledWith({ preference: 'zh-Hans', locale: 'zh-Hans' })

    listener.mockClear()
    await owner.setPreference('zh-Hans')
    expect(listener).not.toHaveBeenCalled()
  })

  it('keeps a committed preference successful when a listener throws', async () => {
    const repository = await createRepository()
    const owner = new LocalePreferenceOwner(['en-US'], repository)
    owner.subscribe(() => {
      throw new Error('renderer broadcast failed')
    })

    await expect(owner.setPreference('zh-Hans')).resolves.toEqual({
      preference: 'zh-Hans',
      locale: 'zh-Hans'
    })
    await expect(repository.getSettings()).resolves.toMatchObject({
      localePreference: 'zh-Hans'
    })
  })

  it('imports the historical renderer cache only when settings has no locale', async () => {
    const repository = await createRepository()
    const owner = new LocalePreferenceOwner(['en-US'], repository)

    await expect(owner.initialize('zh-Hans')).resolves.toEqual({
      preference: 'zh-Hans',
      locale: 'zh-Hans'
    })
    await expect(repository.getSettings()).resolves.toMatchObject({
      localePreference: 'zh-Hans'
    })

    const reloaded = new LocalePreferenceOwner(['en-US'], repository, 'zh-Hans')
    await expect(reloaded.initialize('en')).resolves.toEqual({
      preference: 'zh-Hans',
      locale: 'zh-Hans'
    })
    await expect(repository.getSettings()).resolves.toMatchObject({
      localePreference: 'zh-Hans'
    })
  })

  it('rejects unsupported preferences and translates native messages', async () => {
    const owner = new LocalePreferenceOwner(['en-US'], await createRepository())

    expect(() => owner.setPreference('it')).toThrow('Invalid language preference')
    expect(() => owner.setPreference('zh-Hant')).toThrow('Invalid language preference')
    expect(translateNativeMessage('zh-Hans', 'Quit', { context: 'verb' })).not.toBe('Quit')
    expect(
      translateNativeMessage('zh-Hans', '{{count}} notebooks already exist in the chosen directory.', {
        count: 3
      })
    ).toContain('3')
  })

  it('updates native translations before a preference change resolves', async () => {
    const owner = new LocalePreferenceOwner(['en-US'], await createRepository())

    expect(owner.t('Quit', { context: 'verb' })).toBe('Quit')
    await owner.setPreference('zh-Hans')
    expect(owner.t('Quit', { context: 'verb' })).not.toBe('Quit')
    await owner.setPreference('en')
    expect(owner.t('Quit', { context: 'verb' })).toBe('Quit')
  })
})
