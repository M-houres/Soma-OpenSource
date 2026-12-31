// Shared geometry for the three composer resource pickers. Keeping the width, height, header,
// scroll region and footer in one place prevents the Specialist, Skill and Research data panels
// from drifting apart as their contents grow. The 19rem cap also fits above the composer in the
// narrowest supported window, so all three panels resolve to the same real height.
export const COMPOSER_PICKER_PANEL_MAX_HEIGHT_PX = 19 * 16

export type ComposerPickerKind = 'specialist' | 'skill' | 'database'

export const COMPOSER_PICKER_OPEN_EVENT = 'soma:composer-picker-open'

export const announceComposerPickerOpen = (picker: ComposerPickerKind): void => {
  window.dispatchEvent(
    new CustomEvent<ComposerPickerKind>(COMPOSER_PICKER_OPEN_EVENT, {
      detail: picker
    })
  )
}

export const composerPickerPanelSizeClass = 'h-[min(50vh,19rem)] w-[min(27.5rem,calc(100vw-1rem))]'

export const composerPickerPanelShellClass =
  'flex flex-col overflow-hidden rounded-xl border border-border-200 bg-bg-000 p-1.5 text-text-000 shadow-menu'

export const composerPickerHeaderClass =
  'mb-1 flex shrink-0 items-center gap-2 border-b border-border-200 px-1.5 pb-1.5'

export const composerPickerSearchInputClass =
  'h-7 min-w-0 flex-1 bg-transparent text-sm text-text-000 outline-none placeholder:text-text-300 [&::-webkit-search-cancel-button]:hidden'

export const composerPickerListClass = 'min-h-0 flex-1 overflow-y-auto overscroll-contain'

export const composerPickerFooterClass =
  'mt-1 flex shrink-0 items-center gap-2 rounded-lg border border-border-200 bg-bg-000 px-2 py-1.5 text-left text-xs font-medium text-text-200 hover:bg-bg-200 hover:text-text-000'

export const composerPickerCloseButtonClass =
  'grid size-6 shrink-0 place-items-center rounded-md text-text-300 hover:bg-bg-200 hover:text-text-000'
