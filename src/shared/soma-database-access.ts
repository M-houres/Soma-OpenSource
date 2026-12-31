// Data contract: accessState=paid outranks browser/application. A paid source must never be
// presented as "open the site" or "apply for access"; direct Connector access still wins.
export type DatabaseAccessPath = 'connector' | 'browser' | 'application' | 'paid' | 'directory'

export type DatabaseAccessResolution = {
  path: DatabaseAccessPath
  actionable: boolean
  reasonKey: string
}

export const DATABASE_ACCESS_REASON_KEYS = {
  connector: 'database.access.connector',
  browser: 'database.access.browser',
  application: 'database.access.application',
  paid: 'database.access.paid',
  directory: 'database.access.directory'
} as const

export function resolveDatabaseAccessPath(input: {
  readiness?: string
  accessState?: string
  connectorIds?: readonly string[]
}): DatabaseAccessResolution {
  const readiness = input.readiness?.trim().toUpperCase()
  const accessState = input.accessState?.trim().toLowerCase()

  // The bundled source-to-Connector map is the authoritative delivery route. A partial or
  // needs-review readiness state describes coverage, not whether the Connector exists. Keep the
  // research browser as a browsing route because it opens approved public pages rather than
  // exposing a source-specific query API.
  if ((input.connectorIds ?? []).some((id) => id !== 'research-browser')) {
    return {
      path: 'connector',
      actionable: true,
      reasonKey: DATABASE_ACCESS_REASON_KEYS.connector
    }
  }
  if (accessState === 'paid') {
    return {
      path: 'paid',
      actionable: true,
      reasonKey: DATABASE_ACCESS_REASON_KEYS.paid
    }
  }
  if (readiness === 'BROWSER_FLOW' || readiness === 'READY_FILE') {
    return {
      path: 'browser',
      actionable: true,
      reasonKey: DATABASE_ACCESS_REASON_KEYS.browser
    }
  }
  if (
    readiness === 'APPLICATION_FLOW' ||
    readiness === 'NEEDS_AUTH' ||
    accessState === 'application'
  ) {
    return {
      path: 'application',
      actionable: true,
      reasonKey: DATABASE_ACCESS_REASON_KEYS.application
    }
  }
  return {
    path: 'directory',
    actionable: false,
    reasonKey: DATABASE_ACCESS_REASON_KEYS.directory
  }
}
