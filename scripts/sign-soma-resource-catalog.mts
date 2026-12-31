import { createPrivateKey, sign } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

import { somaResourceCatalogSchema } from '../src/shared/soma-resource-catalog.ts'
import {
  SOMA_RESOURCE_CATALOG_KEY_ID,
  somaResourceCatalogSignaturePayload
} from '../src/shared/soma-resource-catalog-signature.ts'

const input = resolve(process.argv[2] ?? 'out/soma-resource-catalog.json')
const output = resolve(process.argv[3] ?? input.replace(/\.json$/u, '.signed.json'))
const keyPath = resolve(
  process.env.SOMA_RESOURCE_CATALOG_SIGNING_KEY ??
    'C:/Users/m/.soma/soma-resource-catalog-signing-key.json'
)

const keyFile = JSON.parse(readFileSync(keyPath, 'utf8')) as {
  keyId?: unknown
  privateKey?: unknown
}
if (keyFile.keyId !== SOMA_RESOURCE_CATALOG_KEY_ID || typeof keyFile.privateKey !== 'string') {
  throw new Error('Resource catalog signing key file is missing the expected keyId/privateKey.')
}

const parsed = somaResourceCatalogSchema.parse(JSON.parse(readFileSync(input, 'utf8')))
const { signature: _existingSignature, ...unsigned } = parsed
const catalog = {
  ...unsigned,
  issuedAt: unsigned.issuedAt ?? new Date().toISOString()
}
const privateKey = createPrivateKey({
  key: Buffer.from(keyFile.privateKey, 'base64'),
  format: 'der',
  type: 'pkcs8'
})
const value = sign(
  null,
  Buffer.from(somaResourceCatalogSignaturePayload(catalog), 'utf8'),
  privateKey
).toString('base64')

writeFileSync(
  output,
  `${JSON.stringify({ ...catalog, signature: { keyId: SOMA_RESOURCE_CATALOG_KEY_ID, value } }, null, 2)}\n`,
  'utf8'
)
console.log(
  `[soma-resource-catalog] signed ${output} (${catalog.skillGroups?.length ?? 0} groups, ${catalog.databases?.length ?? 0} databases)`
)
