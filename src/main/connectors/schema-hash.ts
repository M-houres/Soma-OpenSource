import { createHash } from 'node:crypto'

import type { ToolDescriptor } from '@aipoch/connector-core'

// JSON Schema objects can arrive with different own-property insertion order across builds. Sort
// recursively so a schema hash changes only when the agent-facing contract changes.
const canonicalJson = (value: unknown): string => {
  if (value === null || typeof value !== 'object') return JSON.stringify(value)
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`
  const record = value as Record<string, unknown>
  return `{${Object.keys(record)
    .sort()
    .map((key) => `${JSON.stringify(key)}:${canonicalJson(record[key])}`)
    .join(',')}}`
}

const digestBytes = (value: string | Uint8Array): string =>
  createHash('sha256').update(value).digest('hex')

const connectorSchemaDigest = (tools: readonly ToolDescriptor[]): string => {
  const schemas = tools
    .map((tool) => ({
      id: tool.id,
      connector: tool.connector,
      description: tool.description,
      input: tool.input,
      returns: tool.returns ?? null,
      exampleArgs: tool.exampleArgs ?? null,
      required: tool.required ?? null,
      format: tool.format ?? 'json'
    }))
    .sort((left, right) => left.id.localeCompare(right.id))
  return digestBytes(canonicalJson(schemas))
}

const contentVersion = (digest: string): string => `0.0.0+sha256.${digest}`

export { canonicalJson, connectorSchemaDigest, contentVersion, digestBytes }
