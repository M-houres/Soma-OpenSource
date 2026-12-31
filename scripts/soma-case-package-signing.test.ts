import { createHash, createPublicKey, generateKeyPairSync, verify } from 'node:crypto'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

import { afterEach, describe, expect, it } from 'vitest'

import { somaCasePackageSignaturePayload } from '../src/shared/soma-case-delivery'

import {
  signCasePackageArtifact,
  verifyCasePackageArtifact
} from './lib/soma-case-package-signing.mjs'

const temporaryRoots: string[] = []

const createKeys = (): { privateKeyPem: string; publicKeyPem: string } => {
  const { privateKey, publicKey } = generateKeyPairSync('ed25519')
  return {
    privateKeyPem: privateKey.export({ format: 'pem', type: 'pkcs8' }).toString(),
    publicKeyPem: publicKey.export({ format: 'pem', type: 'spki' }).toString()
  }
}

afterEach(async () => {
  await Promise.all(temporaryRoots.splice(0).map((root) => rm(root, { recursive: true, force: true })))
})

describe('Soma case package signing', () => {
  it('signs the exact desktop canonical payload and verifies the artifact', () => {
    const keys = createKeys()
    const zipBytes = Buffer.from('PK\u0003\u0004signed-case-package')
    const signed = signCasePackageArtifact({
      caseId: 'verified-case-001',
      version: '1.0.0',
      zipBytes,
      publicBaseUrl: 'https://soma.restin.top/v1/case-packages/',
      signingKeyId: 'case-release-1',
      privateKeyPem: keys.privateKeyPem
    })
    const artifact = signed.metadata.casePackageArtifact
    const sha256 = createHash('sha256').update(zipBytes).digest('hex')

    expect(artifact).toMatchObject({ sha256, bytes: zipBytes.length, signingKeyId: 'case-release-1' })
    expect(artifact.url).toBe(
      `https://soma.restin.top/v1/case-packages/verified-case-001-1.0.0-${sha256}.zip`
    )
    expect(
      verify(
        null,
        somaCasePackageSignaturePayload(
          { caseId: 'verified-case-001', version: '1.0.0' },
          artifact
        ),
        createPublicKey(keys.publicKeyPem),
        Buffer.from(artifact.signatureBase64, 'base64')
      )
    ).toBe(true)
    expect(
      verifyCasePackageArtifact({
        caseId: 'verified-case-001',
        version: '1.0.0',
        artifact,
        publicKeyPem: keys.publicKeyPem
      })
    ).toBe(true)
    expect(
      verifyCasePackageArtifact({
        caseId: 'verified-case-001',
        version: '2.0.0',
        artifact,
        publicKeyPem: keys.publicKeyPem
      })
    ).toBe(false)
  })

  it('rejects insecure package origins and malformed identities', () => {
    const keys = createKeys()
    expect(() =>
      signCasePackageArtifact({
        caseId: 'Verified Case',
        version: '1.0.0',
        zipBytes: Buffer.from('PK'),
        publicBaseUrl: 'https://soma.restin.top/v1/case-packages/',
        signingKeyId: 'case-release-1',
        privateKeyPem: keys.privateKeyPem
      })
    ).toThrow('caseId')
    expect(() =>
      signCasePackageArtifact({
        caseId: 'verified-case-001',
        version: '1.0.0',
        zipBytes: Buffer.from('PK'),
        publicBaseUrl: 'http://soma.restin.top/v1/case-packages/',
        signingKeyId: 'case-release-1',
        privateKeyPem: keys.privateKeyPem
      })
    ).toThrow('HTTPS')
  })

  it('writes an operator-ready descriptor through the CLI', async () => {
    const root = await mkdtemp(join(tmpdir(), 'soma-case-signer-'))
    temporaryRoots.push(root)
    const keys = createKeys()
    const zipPath = join(root, 'case.zip')
    const keyPath = join(root, 'case-private-key.pem')
    const outputPath = join(root, 'case-package.json')
    const zipBytes = Buffer.from('PK\u0003\u0004cli-case-package')
    await Promise.all([
      writeFile(zipPath, zipBytes),
      writeFile(keyPath, keys.privateKeyPem, { mode: 0o600 })
    ])

    const script = fileURLToPath(new URL('./sign-soma-case-package.mjs', import.meta.url))
    const result = spawnSync(
      process.execPath,
      [
        script,
        '--zip',
        zipPath,
        '--case-id',
        'verified-case-001',
        '--version',
        '1.0.0',
        '--public-base-url',
        'https://soma.restin.top/v1/case-packages/',
        '--key-id',
        'case-release-1',
        '--private-key',
        keyPath,
        '--output',
        outputPath
      ],
      { encoding: 'utf8' }
    )

    expect(result.status, result.stderr).toBe(0)
    const descriptor = JSON.parse(await readFile(outputPath, 'utf8')) as ReturnType<
      typeof signCasePackageArtifact
    >
    expect(
      verifyCasePackageArtifact({
        caseId: 'verified-case-001',
        version: '1.0.0',
        artifact: descriptor.metadata.casePackageArtifact,
        publicKeyPem: keys.publicKeyPem
      })
    ).toBe(true)
  })
})
