import { describe, expect, it } from 'vitest'

import { findSomaResearchBrowserSource } from '../../shared/soma-research-browser'
import {
  assertSafeResearchBrowserFilename,
  boundedInteger,
  isResearchBrowserNavigationAllowed,
  isResearchBrowserSubresourceAllowed,
  resolveResearchBrowserUrl
} from './research-browser-policy'

const nhanes = findSomaResearchBrowserSource('SOMA-DB-0001')!

describe('Research Browser URL policy', () => {
  it('resolves relative paths inside the selected official source', () => {
    expect(resolveResearchBrowserUrl(nhanes, '/nchs/nhanes/continuousnhanes/default.aspx?BeginYear=2023')).toBe(
      'https://www.cdc.gov/nchs/nhanes/continuousnhanes/default.aspx?BeginYear=2023'
    )
  })

  it('rejects foreign hosts, credentials, insecure URLs, and non-443 ports', () => {
    expect(() => resolveResearchBrowserUrl(nhanes, 'https://example.com/')).toThrow(/restricted/u)
    expect(() => resolveResearchBrowserUrl(nhanes, 'http://www.cdc.gov/nchs/nhanes/')).toThrow(/HTTPS/u)
    expect(() => resolveResearchBrowserUrl(nhanes, 'https://user:pass@www.cdc.gov/')).toThrow(
      /embedded credentials/u
    )
    expect(() => resolveResearchBrowserUrl(nhanes, 'https://www.cdc.gov:8443/')).toThrow(/port 443/u)
  })

  it('allows only official hosts for top-level navigation and HTTPS subresources', () => {
    expect(isResearchBrowserNavigationAllowed('https://trialsearch.who.int/')).toBe(true)
    expect(isResearchBrowserNavigationAllowed('https://www.chictr.org.cn/')).toBe(true)
    expect(isResearchBrowserNavigationAllowed('https://example.com/')).toBe(false)
    expect(isResearchBrowserNavigationAllowed('file:///C:/secret.txt')).toBe(false)
    expect(isResearchBrowserSubresourceAllowed('https://cdn.example.org/app.js')).toBe(true)
    expect(isResearchBrowserSubresourceAllowed('http://cdn.example.org/app.js')).toBe(false)
    expect(isResearchBrowserSubresourceAllowed('data:image/png;base64,AA==')).toBe(true)
  })
})

describe('Research Browser download policy', () => {
  it('accepts research data files and strips path components', () => {
    expect(assertSafeResearchBrowserFilename('../../DEMO.XPT')).toBe('DEMO.XPT')
    expect(assertSafeResearchBrowserFilename('table.csv')).toBe('table.csv')
    expect(assertSafeResearchBrowserFilename('archive.tar.gz')).toBe('archive.tar.gz')
  })

  it('rejects executable and extensionless downloads', () => {
    expect(() => assertSafeResearchBrowserFilename('setup.exe')).toThrow(/does not save/u)
    expect(() => assertSafeResearchBrowserFilename('script.ps1')).toThrow(/does not save/u)
    expect(() => assertSafeResearchBrowserFilename('README')).toThrow(/extensionless/u)
  })
})

describe('boundedInteger', () => {
  it('clamps finite integers and falls back for invalid values', () => {
    expect(boundedInteger(12.9, 1, 1, 10)).toBe(10)
    expect(boundedInteger(-2, 5, 1, 10)).toBe(1)
    expect(boundedInteger('7', 5, 1, 10)).toBe(5)
  })
})
