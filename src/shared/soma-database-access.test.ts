import { describe, expect, it } from 'vitest'

import { DATABASE_ACCESS_REASON_KEYS, resolveDatabaseAccessPath } from './soma-database-access'

describe('resolveDatabaseAccessPath', () => {
  it('maps READY_API with a Connector to direct connector access', () => {
    expect(
      resolveDatabaseAccessPath({
        readiness: 'READY_API',
        accessState: 'direct',
        connectorIds: ['pubmed']
      })
    ).toEqual({
      path: 'connector',
      actionable: true,
      reasonKey: DATABASE_ACCESS_REASON_KEYS.connector
    })
  })

  it('keeps a real Connector route when readiness is partial or needs review', () => {
    for (const readiness of ['PARTIAL_ACCESS', 'NEEDS_ENDPOINT', 'NEEDS_RETEST']) {
      expect(
        resolveDatabaseAccessPath({
          readiness,
          accessState: 'direct',
          connectorIds: ['genes']
        }).path,
        readiness
      ).toBe('connector')
    }
  })

  it('keeps the shared research browser as a browser route for file and web flows', () => {
    for (const readiness of ['BROWSER_FLOW', 'READY_FILE']) {
      expect(
        resolveDatabaseAccessPath({
          readiness,
          accessState: 'direct',
          connectorIds: ['research-browser']
        }).path,
        readiness
      ).toBe('browser')
    }
  })

  it.each(['BROWSER_FLOW', 'READY_FILE'])('maps %s to browser access', (readiness) => {
    expect(resolveDatabaseAccessPath({ readiness })).toEqual({
      path: 'browser',
      actionable: true,
      reasonKey: DATABASE_ACCESS_REASON_KEYS.browser
    })
  })

  it.each(['APPLICATION_FLOW', 'NEEDS_AUTH'])('maps %s to application access', (readiness) => {
    expect(resolveDatabaseAccessPath({ readiness })).toEqual({
      path: 'application',
      actionable: true,
      reasonKey: DATABASE_ACCESS_REASON_KEYS.application
    })
  })

  it('uses application access state when readiness is absent', () => {
    expect(resolveDatabaseAccessPath({ accessState: 'application' }).path).toBe('application')
  })

  it('maps paid access separately from directory-only access', () => {
    expect(resolveDatabaseAccessPath({ accessState: 'paid' })).toEqual({
      path: 'paid',
      actionable: true,
      reasonKey: DATABASE_ACCESS_REASON_KEYS.paid
    })
    expect(
      resolveDatabaseAccessPath({ readiness: 'READY_API', accessState: 'paid', connectorIds: [] })
        .path
    ).toBe('paid')
  })

  it.each(['APPLICATION_FLOW', 'BROWSER_FLOW'] as const)(
    'keeps paid ahead of %s when both apply',
    (readiness) => {
      expect(resolveDatabaseAccessPath({ readiness, accessState: 'paid' }).path).toBe('paid')
    }
  )

  it.each(['BROWSER_FLOW', 'READY_FILE', 'APPLICATION_FLOW', 'NEEDS_AUTH', 'READY_API'])(
    'keeps paid visible when readiness is %s',
    (readiness) => {
      expect(resolveDatabaseAccessPath({ readiness, accessState: 'paid' }).path).toBe('paid')
    }
  )

  it('prefers a real Connector over the paid access state', () => {
    expect(
      resolveDatabaseAccessPath({
        readiness: 'READY_API',
        accessState: 'paid',
        connectorIds: ['x']
      }).path
    ).toBe('connector')
  })

  it.each(['PARTIAL_ACCESS', 'NEEDS_ENDPOINT', 'NEEDS_RETEST', undefined, 'UNKNOWN'])(
    'falls back to directory-only for %s',
    (readiness) => {
      expect(resolveDatabaseAccessPath({ readiness })).toEqual({
        path: 'directory',
        actionable: false,
        reasonKey: DATABASE_ACCESS_REASON_KEYS.directory
      })
    }
  )

  it('does not claim connector access when READY_API has no Connector IDs', () => {
    expect(resolveDatabaseAccessPath({ readiness: 'READY_API', connectorIds: [] }).path).toBe(
      'directory'
    )
  })
})
