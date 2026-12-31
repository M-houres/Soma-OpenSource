import { readFileSync } from 'node:fs'
import { beforeEach, expect, it, vi } from 'vitest'

vi.mock('node:fs', async (importOriginal) => {
  const fs = await importOriginal<typeof import('node:fs')>()
  return { ...fs, readFileSync: vi.fn(fs.readFileSync) }
})

beforeEach(() => {
  vi.resetModules()
  vi.mocked(readFileSync).mockClear()
})

it('reads no catalog for English and loads Simplified Chinese only when selected', async () => {
  const { createNativeI18n } = await import('./main-process-messages')
  const instance = createNativeI18n('en')
  expect(instance.t('Quit', { context: 'verb' })).toBe('Quit')
  expect(readFileSync).not.toHaveBeenCalled()

  await instance.changeLanguage('zh-Hans')
  expect(instance.t('Quit', { context: 'verb' })).not.toBe('Quit')
  expect(readFileSync).toHaveBeenCalledTimes(1)
  expect(Object.keys(instance.store.data).sort()).toEqual(['en', 'zh-Hans'])

  const other = createNativeI18n('zh-Hans')
  expect(other.isInitialized).toBe(true)
  expect(readFileSync).toHaveBeenCalledTimes(1)
})

it('does not cache a failed file read and permits a fresh instance to retry', async () => {
  const { createNativeI18n } = await import('./main-process-messages')
  vi.mocked(readFileSync).mockImplementationOnce(() => {
    throw new Error('missing catalog')
  })
  expect(() => createNativeI18n('zh-Hans')).toThrow('missing catalog')
  expect(createNativeI18n('zh-Hans').t('Quit', { context: 'verb' })).not.toBe('Quit')
})

it('leaves the persisted preference and listeners unchanged when the target catalog is missing', async () => {
  const { LocalePreferenceOwner } = await import('./owner')
  const setLocalePreference = vi.fn(async () => {})
  const owner = new LocalePreferenceOwner(
    ['en-US'],
    { setLocalePreference } as unknown as import('../settings/repository').SettingsRepository,
    'en'
  )
  const listener = vi.fn()
  owner.subscribe(listener)
  vi.mocked(readFileSync).mockImplementationOnce(() => {
    throw new Error('missing catalog')
  })
  await expect(owner.setPreference('zh-Hans')).rejects.toThrow('missing catalog')
  expect(setLocalePreference).not.toHaveBeenCalled()
  expect(listener).not.toHaveBeenCalled()
  expect(owner.snapshot()).toEqual({ preference: 'en', locale: 'en' })
  await owner.setPreference('zh-Hans')
  expect(owner.t('Quit', { context: 'verb' })).not.toBe('Quit')
  expect(setLocalePreference).toHaveBeenCalledOnce()
})
