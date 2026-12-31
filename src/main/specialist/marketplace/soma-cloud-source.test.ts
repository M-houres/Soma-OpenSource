import { createHash, createPublicKey } from 'node:crypto'

import { describe, expect, it } from 'vitest'

import { SOMA_CLOUD_MARKETPLACE_SOURCE } from './soma-cloud-source'

describe('Soma cloud Specialist Marketplace source', () => {
  it('serves signed Specialist metadata and artifacts from the Soma CDN', () => {
    expect(SOMA_CLOUD_MARKETPLACE_SOURCE).toMatchObject({
      id: 'soma-cloud',
      name: 'Soma 云端专家市场',
      metadataBaseUrls: ['https://soma.restin.top/specialist-marketplace/v2/'],
      artifactBaseUrls: ['https://soma.restin.top/specialist-marketplace/v2/']
    })
    const publicKey = Object.values(SOMA_CLOUD_MARKETPLACE_SOURCE.trustedKeys)[0]
    expect(
      createPublicKey({ key: Buffer.from(publicKey, 'base64'), format: 'der', type: 'spki' })
        .asymmetricKeyType
    ).toBe('ed25519')
    expect(createHash('sha256').update(Buffer.from(publicKey, 'base64')).digest('hex')).toBe(
      '7189e143f77f7186ff7447088e1b097fc1104af44ac2bc83c100e5cd29386321'
    )
  })
})
