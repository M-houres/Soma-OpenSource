import { describe, expect, it } from 'vitest'

import {
  DEFAULT_LANGUAGE_PREFERENCE,
  DEFAULT_LOCALE,
  htmlLang,
  isLanguagePreference,
  isLocale,
  resolveLocale,
  resolveLocaleFromTags
} from './locale'

describe('resolveLocaleFromTags', () => {
  it('matches English and all Chinese tags', () => {
    expect(resolveLocaleFromTags(['en'])).toBe('en')
    expect(resolveLocaleFromTags(['en-US'])).toBe('en')
    expect(resolveLocaleFromTags(['en-GB'])).toBe('en')
    expect(resolveLocaleFromTags(['zh'])).toBe('zh-Hans')
    expect(resolveLocaleFromTags(['zh-CN'])).toBe('zh-Hans')
    expect(resolveLocaleFromTags(['zh-Hans-HK'])).toBe('zh-Hans')
    expect(resolveLocaleFromTags(['zh-TW'])).toBe('zh-Hans')
    expect(resolveLocaleFromTags(['zh-Hant'])).toBe('zh-Hans')
    expect(resolveLocaleFromTags(['ZH_hant'])).toBe('zh-Hans')
    expect(resolveLocaleFromTags(['zh-CHT'])).toBe('zh-Hans')
  })

  it('walks the whole list and falls back to English for unsupported languages', () => {
    expect(resolveLocaleFromTags(['ja-JP', 'zh-CN'])).toBe('zh-Hans')
    expect(resolveLocaleFromTags(['zh-TW', 'en'])).toBe('zh-Hans')
    expect(resolveLocaleFromTags(['en', 'zh-TW'])).toBe('en')
    expect(resolveLocaleFromTags(['ja', 'ko', 'de-DE'])).toBe('en')
    expect(resolveLocaleFromTags([])).toBe('en')
    expect(resolveLocaleFromTags([''])).toBe('en')
  })
})

describe('resolveLocale', () => {
  it('consults the host list for the system preference', () => {
    expect(resolveLocale('system', ['zh-TW'])).toBe('zh-Hans')
    expect(resolveLocale('system', ['ja-JP'])).toBe('en')
  })

  it('returns an explicit preference verbatim, ignoring the host list', () => {
    expect(resolveLocale('en', ['zh-TW'])).toBe('en')
    expect(resolveLocale('zh-Hans', ['en-US'])).toBe('zh-Hans')
  })
})

describe('guards and constants', () => {
  it('recognizes only the shipped locales and preferences', () => {
    expect(isLocale('en')).toBe(true)
    expect(isLocale('zh-Hans')).toBe(true)
    expect(isLocale('zh-Hant')).toBe(false)
    expect(isLocale('ja')).toBe(false)
    expect(isLocale('zh-CN')).toBe(false)
    expect(isLocale('system')).toBe(false)
    expect(isLocale(undefined)).toBe(false)
    expect(isLanguagePreference('system')).toBe(true)
    expect(isLanguagePreference('zh-Hans')).toBe(true)
    expect(isLanguagePreference('zh-Hant')).toBe(false)
    expect(isLanguagePreference('ja')).toBe(false)
  })

  it('defaults to system with an English fallback', () => {
    expect(DEFAULT_LANGUAGE_PREFERENCE).toBe('system')
    expect(DEFAULT_LOCALE).toBe('en')
  })

  it('emits valid BCP-47 html lang values', () => {
    expect(htmlLang('en')).toBe('en')
    expect(htmlLang('zh-Hans')).toBe('zh-Hans')
  })
})
