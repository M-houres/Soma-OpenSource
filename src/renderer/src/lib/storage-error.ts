import { DATA_ROOT_SELECTION_CHANGED } from '../../../shared/storage'

// The main process classifies storage problems as English copy. Keep those stable strings here so
// the renderer translates them instead of showing raw diagnostics to a non-English reader.
const TRANSLATABLE_STORAGE_ERRORS = new Set([
  'The selected folder does not exist.',
  'The selected folder is not usable.',
  'The selected folder already contains Soma data. Pick an empty folder.',
  "Soma can't write to this folder. Make sure you have permission to it — on macOS, grant access when prompted, or pick a folder inside your home directory.",
  "This location's path is too long for Windows. Choose a folder closer to the drive root so your files stay within Windows' 260-character path limit.",
  'This folder holds an unfinished data move. Finish or discard that move before using it here.',
  'The new data location contains runtime data that Soma cannot safely replace. Choose another location or remove that data first.',
  'A different folder named Soma already exists here. Choose another location.'
])

// Existing backend diagnostics retain their details; this actionable selection error is shared
// by inspection, adoption and migration and translated at every renderer entry point.
export const storageErrorMessage = (
  message: string | undefined,
  t: (key: string) => string
): string | undefined => {
  if (message === DATA_ROOT_SELECTION_CHANGED) {
    return t('The selected data folder changed. Check the location and confirm it again.')
  }
  return message !== undefined && TRANSLATABLE_STORAGE_ERRORS.has(message) ? t(message) : message
}
