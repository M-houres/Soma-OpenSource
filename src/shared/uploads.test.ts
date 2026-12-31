import { describe, expect, it } from 'vitest'

import {
  createUploadVersionReference,
  formatUploadSizeLimit,
  uploadIdentityKey,
  uploadApplicationCommandContracts,
  parseUploadVersionReference
} from './uploads'
import { sanitizeUploadedAttachment } from './session-persistence/message-content'

describe('formatUploadSizeLimit', () => {
  it('formats exact binary-unit boundaries for the user-facing upload limit', () => {
    expect(formatUploadSizeLimit(1023)).toBe('1023 B')
    expect(formatUploadSizeLimit(1024)).toBe('1 KB')
    expect(formatUploadSizeLimit(1024 * 1024)).toBe('1 MB')
    expect(formatUploadSizeLimit(1024 * 1024 * 1024)).toBe('1 GB')
  })

  it('retains one decimal place for fractional gigabyte limits', () => {
    expect(formatUploadSizeLimit(1.5 * 1024 * 1024 * 1024)).toBe('1.5 GB')
  })
})

describe('upload Version references', () => {
  it('round-trips the Project and Session ownership scope', () => {
    const reference = createUploadVersionReference('version-1', {
      projectId: 'project/with spaces',
      sessionId: 'session-1'
    })

    expect(parseUploadVersionReference(reference)).toEqual({
      projectId: 'project/with spaces',
      sessionId: 'session-1',
      versionId: 'version-1'
    })
  })

  it('keeps pre-scope references readable for migration', () => {
    expect(parseUploadVersionReference('upload-version:version-legacy')).toEqual({
      versionId: 'version-legacy'
    })
  })
})

describe('durable unreadable image identity', () => {
  it('matches both the logical upload and immutable version', () => {
    expect(uploadIdentityKey({ id: 'upload-1', versionId: 'version-1' })).not.toBe(
      uploadIdentityKey({ id: 'upload-1', versionId: 'version-2' })
    )
    expect(uploadIdentityKey({ id: 'upload-1', versionId: 'version-1' })).toBe(
      uploadIdentityKey({ id: 'upload-1', versionId: 'version-1' })
    )
  })

  it('keeps the warning marker when Session JSON is sanitized', () => {
    expect(
      sanitizeUploadedAttachment({
        id: 'upload-1',
        versionId: 'version-1',
        versionNumber: 1,
        sessionId: 'session-1',
        name: 'scan.png',
        originalName: 'scan.png',
        mimeType: 'image/png',
        size: 10,
        sha256: 'a'.repeat(64),
        imageUnreadable: true
      })
    ).toMatchObject({ imageUnreadable: true })
    expect(
      sanitizeUploadedAttachment({
        id: 'upload-1',
        sessionId: 'session-1',
        name: 'scan.png',
        originalName: 'scan.png',
        size: 10,
        imageUnreadable: 'yes'
      })
    ).not.toHaveProperty('imageUnreadable')
  })
})

describe('upload version numeric bounds', () => {
  const attachment = {
    id: 'upload',
    sessionId: 'session',
    name: 'empty.txt',
    originalName: 'empty.txt',
    path: 'uploads/empty.txt',
    size: 0
  }
  it.each([-1, 0, 1.5])('rejects version number %s at finalization', (versionNumber) => {
    expect(() =>
      uploadApplicationCommandContracts.finalizeSession.args.parse([
        { sessionId: 'session', attachments: [{ ...attachment, versionNumber }] }
      ])
    ).toThrow()
  })
  it.each([undefined, 1])(
    'preserves empty and legacy attachments with version %s',
    (versionNumber) => {
      const request = {
        sessionId: 'session',
        attachments: [{ ...attachment, ...(versionNumber === undefined ? {} : { versionNumber }) }]
      }
      expect(uploadApplicationCommandContracts.finalizeSession.args.parse([request])).toEqual([
        request
      ])
    }
  )
})
