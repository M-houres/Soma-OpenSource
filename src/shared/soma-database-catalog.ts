import {
  SOMA_DATABASE_SOURCES,
  type SomaDatabaseSource
} from './soma-database-sources.generated'

export { SOMA_DATABASE_SOURCES, type SomaDatabaseSource }

// A read-only index over the bundled, audited catalog. Hosted overrides may change presentation,
// but they cannot invent a data source that this build does not know how to describe.
export const SOMA_DATABASE_SOURCE_BY_ID: ReadonlyMap<string, SomaDatabaseSource> = new Map(
  SOMA_DATABASE_SOURCES.map((source) => [source.id, source] as const)
)

export const resolveSomaDatabaseSource = (id: string): SomaDatabaseSource | undefined =>
  SOMA_DATABASE_SOURCE_BY_ID.get(id)
