import type { TFunction } from 'i18next'

import {
  MAX_COMPOSER_ATTACHMENTS,
  MAX_UPLOAD_FILE_BYTES,
  formatUploadSizeLimit
} from '../../../../shared/uploads'

// Result of applying the composer size/count limits to an incoming batch of files.
export type ComposerAttachmentIntake = {
  accepted: File[]
  oversized: File[]
  // Files dropped only because the remaining attachment slots ran out, after oversized files
  // were excluded. A non-zero value means the composer accepted a prefix of the batch.
  skippedForLimit: number
}

// Applies per-file size and total count limits before any file is read or uploaded.
export const planComposerAttachmentIntake = (
  files: File[],
  currentAttachmentCount: number
): ComposerAttachmentIntake => {
  // Oversized files are dropped and reported by name; they are never read or staged.
  const oversized = files.filter((file) => file.size > MAX_UPLOAD_FILE_BYTES)
  const withinSize = files.filter((file) => file.size <= MAX_UPLOAD_FILE_BYTES)

  // Accept as much of the batch as the remaining slots allow instead of dropping every file just
  // because one too many was selected. Order is preserved so the prefix is what the user picked.
  const remaining = Math.max(0, MAX_COMPOSER_ATTACHMENTS - currentAttachmentCount)
  const accepted = withinSize.slice(0, remaining)

  return { accepted, oversized, skippedForLimit: withinSize.length - accepted.length }
}

// Builds the one user-facing error that explains both kinds of dropped files. Translated here
// rather than at render time because the message already carries counts and file names.
export const describeComposerAttachmentIntake = (
  intake: ComposerAttachmentIntake,
  t: TFunction
): string | null => {
  const messages: string[] = []
  if (intake.skippedForLimit > 0) {
    messages.push(
      t('Some files were not attached. Each message can include up to {{limit}} files.', {
        limit: MAX_COMPOSER_ATTACHMENTS
      })
    )
  }
  if (intake.oversized.length > 0) {
    messages.push(
      t('{{file}} exceeds the {{limit}} per-file limit.', {
        file: intake.oversized.map((file) => file.name).join(', '),
        limit: formatUploadSizeLimit(MAX_UPLOAD_FILE_BYTES)
      })
    )
  }
  return messages.length > 0 ? messages.join(' ') : null
}
