import { expect, it, vi } from 'vitest'

it('loads Simplified Chinese lazily and shares concurrent preparation', async () => {
  // Global render setup deliberately preloads test catalogs. Reset the runtime modules to exercise
  // a real cold instance rather than accidentally proving the preloaded test path.
  vi.resetModules()
  const { prepareI18nLocale, preparedI18nResources } = await import('./locale-loader')
  expect(prepareI18nLocale('en')).toBeUndefined()
  expect(preparedI18nResources('en')).toEqual({})
  expect(() => preparedI18nResources('zh-Hans')).toThrow('not been prepared')
  const first = prepareI18nLocale('zh-Hans')
  expect(prepareI18nLocale('zh-Hans')).toBe(first)
  await first
  expect(Object.keys(preparedI18nResources('zh-Hans'))).toEqual(['zh-Hans'])
  expect(Object.keys(preparedI18nResources('zh-Hans')['zh-Hans'])).toEqual(['common', 'renderer'])
  expect(prepareI18nLocale('zh-Hans')).toBeUndefined()
  const { initI18n } = await import('./index')
  const instance = initI18n('zh-Hans')
  expect(instance.language).toBe('zh-Hans')
  expect(instance.t('Settings')).not.toBe('Settings')
})
