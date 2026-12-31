#!/usr/bin/env node
import { generateKeyPairSync } from 'node:crypto'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'

const args = process.argv.slice(2)
const option = (name) => {
  const index = args.indexOf(name)
  return index >= 0 ? args[index + 1] : undefined
}
const keyId = option('--key-id')
const privateKeyPath = option('--private-key')
const publicMetadataPath = option('--public-metadata')
if (!keyId || !privateKeyPath || !publicMetadataPath) {
  throw new Error(
    'Usage: generate-specialist-marketplace-key.mjs --key-id <id> --private-key <pem> --public-metadata <json>'
  )
}
if (existsSync(privateKeyPath) || existsSync(publicMetadataPath)) {
  throw new Error('Refusing to overwrite an existing Specialist Marketplace signing key.')
}
if (!/^[a-z0-9][a-z0-9.-]{2,80}$/u.test(keyId)) {
  throw new Error('The Marketplace key id must use lowercase letters, numbers, dots, and hyphens.')
}

const { privateKey, publicKey } = generateKeyPairSync('ed25519')
const privatePem = privateKey.export({ format: 'pem', type: 'pkcs8' })
const publicSpki = publicKey.export({ format: 'der', type: 'spki' }).toString('base64')
mkdirSync(path.dirname(privateKeyPath), { recursive: true })
mkdirSync(path.dirname(publicMetadataPath), { recursive: true })
writeFileSync(privateKeyPath, privatePem, { flag: 'wx', mode: 0o600 })
writeFileSync(
  publicMetadataPath,
  `${JSON.stringify(
    {
      schema_version: 1,
      algorithm: 'ed25519',
      key_id: keyId,
      public_key: publicSpki
    },
    null,
    2
  )}\n`,
  { flag: 'wx', mode: 0o644 }
)
console.log(
  JSON.stringify(
    {
      ok: true,
      keyId,
      privateKeyPath: path.resolve(privateKeyPath),
      publicMetadataPath: path.resolve(publicMetadataPath),
      publicKey: publicSpki
    },
    null,
    2
  )
)
