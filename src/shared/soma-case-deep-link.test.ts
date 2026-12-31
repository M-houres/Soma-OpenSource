import { describe, expect, it } from 'vitest'

import {
  parseSomaCaseDeepLink,
  somaCaseDeepLinkUrl
} from './soma-case-deep-link'

describe('Soma case deep links', () => {
  it('parses and canonicalizes the published case route', () => {
    const link = parseSomaCaseDeepLink('  soma://case/geo-example-001?version=1.2.0  ')
    expect(link).toEqual({
      ok: true,
      value: { caseId: 'geo-example-001', version: '1.2.0' }
    })
    if (link.ok) expect(somaCaseDeepLinkUrl(link.value)).toBe(
      'soma://case/geo-example-001?version=1.2.0'
    )
  })

  it.each([
    ['https://case/x?version=1.0.0', 'not-soma-url'],
    ['soma://library/geo-example-001?version=1.0.0', 'unsupported-route'],
    ['soma://case/geo-example-001/extra?version=1.0.0', 'unsupported-route'],
    ['soma://case/Geo_Example?version=1.0.0', 'invalid-case-id'],
    ['soma://case/%E0%A4%A?version=1.0.0', 'invalid-case-id'],
    ['soma://case/geo-example-001', 'unexpected-query'],
    ['soma://case/geo-example-001?version=latest', 'invalid-version'],
    ['soma://case/geo-example-001?version=1.0.0&token=secret', 'unexpected-query'],
    ['soma://case/geo-example-001?version=1.0.0#payment', 'unsupported-route']
  ] as const)('rejects %s', (input, code) => {
    expect(parseSomaCaseDeepLink(input)).toMatchObject({ ok: false, code })
  })

  it('accepts prerelease and build metadata without inventing a version', () => {
    expect(parseSomaCaseDeepLink('soma://case/geo-001?version=1.0.0-beta.2+build.7')).toEqual({
      ok: true,
      value: { caseId: 'geo-001', version: '1.0.0-beta.2+build.7' }
    })
  })
})
