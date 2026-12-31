import { CONNECTOR_CATALOG } from './catalog'

export const ALL_CONNECTOR_IDS: readonly string[] = Object.freeze(
  CONNECTOR_CATALOG.map((connector) => connector.id)
)
