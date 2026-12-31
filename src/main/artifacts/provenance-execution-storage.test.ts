import { describe, expect, it } from 'vitest'

import {
  decodeArtifactExecutionSnapshotFromStorage,
  encodeArtifactExecutionSnapshotForStorage,
  encodeArtifactExecutionSnapshotForStorageAsync
} from './provenance-execution-storage'

describe('Artifact execution snapshot storage encoding', () => {
  it('round-trips a compressible snapshot as a valid JSON envelope', async () => {
    const snapshot = JSON.stringify({
      schemaVersion: 2,
      runs: Array.from({ length: 100 }, (_, index) => ({
        index,
        output: 'repeated output '.repeat(100)
      }))
    })

    const stored = encodeArtifactExecutionSnapshotForStorage(snapshot)

    expect(stored).not.toBe(snapshot)
    expect(stored.length).toBeLessThan(snapshot.length)
    expect(JSON.parse(stored)).toMatchObject({
      $somaExecutionSnapshotEncoding: 'gzip-base64-v1'
    })
    await expect(encodeArtifactExecutionSnapshotForStorageAsync(snapshot)).resolves.toBe(stored)
    expect(decodeArtifactExecutionSnapshotFromStorage(stored)).toBe(snapshot)
  })

  it('keeps legacy plain JSON and incompressible values unchanged', () => {
    const legacy = '{"schemaVersion":2,"runs":[]}'
    const incompressible = '{"schemaVersion":2,"value":"xyz"}'

    expect(decodeArtifactExecutionSnapshotFromStorage(legacy)).toBe(legacy)
    expect(encodeArtifactExecutionSnapshotForStorage(incompressible)).toBe(incompressible)
    expect(decodeArtifactExecutionSnapshotFromStorage(null)).toBeNull()
    expect(decodeArtifactExecutionSnapshotFromStorage(undefined)).toBeUndefined()
  })

  it('fails closed when an encoded envelope is corrupt', () => {
    expect(() =>
      decodeArtifactExecutionSnapshotFromStorage(
        '{"$somaExecutionSnapshotEncoding":"gzip-base64-v1","data":"not-gzip"}'
      )
    ).toThrow(/could not be decompressed/u)
    expect(() =>
      decodeArtifactExecutionSnapshotFromStorage(
        '{"$somaExecutionSnapshotEncoding":"gzip-base64-v1","data":"'
      )
    ).toThrow(/not valid JSON/u)
  })
})
