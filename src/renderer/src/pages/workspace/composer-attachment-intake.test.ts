// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'

import { MAX_COMPOSER_ATTACHMENTS, MAX_UPLOAD_FILE_BYTES } from '../../../../shared/uploads'
import {
  describeComposerAttachmentIntake,
  planComposerAttachmentIntake
} from './composer-attachment-intake'

// Builds a File-like object with a controlled size without allocating large buffers.
const makeFile = (name: string, size: number): File => {
  const file = new File([], name)
  Object.defineProperty(file, 'size', { value: size })
  return file
}

describe('planComposerAttachmentIntake', () => {
  it('accepts files within the size limit and reports no error', () => {
    const small = makeFile('a.txt', 10)

    const result = planComposerAttachmentIntake([small], 0)

    expect(result.accepted).toEqual([small])
    expect(result.oversized).toEqual([])
    expect(result.skippedForLimit).toBe(0)
  })

  it('skips oversized files while still accepting valid ones', () => {
    const valid = makeFile('ok.txt', 1024)
    const huge = makeFile('big.zip', MAX_UPLOAD_FILE_BYTES + 1)

    const result = planComposerAttachmentIntake([valid, huge], 0)

    expect(result.accepted).toEqual([valid])
    expect(result.oversized).toEqual([huge])
    expect(result.skippedForLimit).toBe(0)
  })

  it('combines multiple oversized file names in the error', () => {
    const first = makeFile('one.bin', MAX_UPLOAD_FILE_BYTES + 1)
    const second = makeFile('two.bin', MAX_UPLOAD_FILE_BYTES + 2)

    const result = planComposerAttachmentIntake([first, second], 0)

    expect(result.accepted).toEqual([])
    expect(result.oversized).toEqual([first, second])
    expect(result.skippedForLimit).toBe(0)
  })

  it('accepts the prefix that fits and reports how many files were skipped', () => {
    const files = Array.from({ length: 3 }, (_, index) => makeFile(`f${index}.txt`, 10))

    const result = planComposerAttachmentIntake(files, MAX_COMPOSER_ATTACHMENTS - 2)

    expect(result.accepted).toEqual(files.slice(0, 2))
    expect(result.oversized).toEqual([])
    expect(result.skippedForLimit).toBe(1)
  })

  it('accepts a batch that exactly fills the remaining slots', () => {
    const files = Array.from({ length: 2 }, (_, index) => makeFile(`f${index}.txt`, 10))

    const result = planComposerAttachmentIntake(files, MAX_COMPOSER_ATTACHMENTS - 2)

    expect(result.accepted).toEqual(files)
    expect(result.skippedForLimit).toBe(0)
  })

  it('skips every file once the composer is full', () => {
    const file = makeFile('late.txt', 10)

    const result = planComposerAttachmentIntake([file], MAX_COMPOSER_ATTACHMENTS)

    expect(result.accepted).toEqual([])
    expect(result.skippedForLimit).toBe(1)
  })

  it('explains both count and size drops in one translated message', () => {
    const file = makeFile('late.txt', 10)
    const huge = makeFile('big.zip', MAX_UPLOAD_FILE_BYTES + 1)
    const intake = planComposerAttachmentIntake([file, huge], MAX_COMPOSER_ATTACHMENTS)

    // Mirrors i18next's interpolation without booting a catalog.
    const t = ((key: string, options?: Record<string, unknown>): string =>
      Object.entries(options ?? {}).reduce(
        (text, [name, value]) => text.replaceAll(`{{${name}}}`, String(value)),
        key
      )) as Parameters<typeof describeComposerAttachmentIntake>[1]

    expect(describeComposerAttachmentIntake(intake, t)).toBe(
      'Some files were not attached. Each message can include up to 10 files. big.zip exceeds the 10 GB per-file limit.'
    )
  })

  it('reports nothing when every file was accepted', () => {
    const intake = planComposerAttachmentIntake([makeFile('ok.txt', 10)], 0)

    expect(describeComposerAttachmentIntake(intake, ((key: string) => key) as never)).toBeNull()
  })
})
