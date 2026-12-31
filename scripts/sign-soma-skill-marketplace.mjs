import { createPrivateKey, createPublicKey, sign } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'

const catalogPath = path.resolve(
  process.argv[2] ?? process.env.SOMA_MARKETPLACE_CATALOG ?? 'marketplace.json'
)
const keyPath = process.env.SOMA_MARKETPLACE_SIGNING_KEY_FILE
const keyId = process.env.SOMA_MARKETPLACE_KEY_ID

if (!keyPath || !keyId) {
  console.error(
    'Set SOMA_MARKETPLACE_SIGNING_KEY_FILE and SOMA_MARKETPLACE_KEY_ID before signing.'
  )
  process.exit(1)
}

const privateKey = createPrivateKey(readFileSync(keyPath))
if (privateKey.asymmetricKeyType !== 'ed25519') {
  console.error('The Soma Marketplace signing key must be Ed25519.')
  process.exit(1)
}
const publicKey = createPublicKey(privateKey)
const publicSpki = publicKey.export({ format: 'der', type: 'spki' }).toString('base64')
const catalog = readFileSync(catalogPath)
const envelope = {
  schema_version: 1,
  algorithm: 'ed25519',
  key_id: keyId,
  public_key: publicSpki,
  signature: sign(null, catalog, privateKey).toString('base64')
}
writeFileSync(`${catalogPath}.sig`, `${JSON.stringify(envelope, null, 2)}\n`, { mode: 0o600 })
console.log(`Signed ${path.basename(catalogPath)} with ${keyId}`)
console.log(`Public SPKI: ${publicSpki}`)
