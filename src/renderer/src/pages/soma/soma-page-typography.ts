// One type scale for the three resource libraries. Page titles, subtitles, and section labels used
// to drift between 28/14/11px on each page, which reads as "some text too big, some too small" at
// Windows display scaling. Every library page imports these tokens instead of repeating classes.
export const SOMA_PAGE_TITLE_CLASS =
  'text-[26px] font-semibold leading-8 tracking-[-0.032em] text-text-000'

export const SOMA_PAGE_SUBTITLE_CLASS =
  'mt-1.5 max-w-[66ch] text-balance text-[13.5px] leading-[22px] text-text-000/70'

export const SOMA_PAGE_HEADER_CLASS = 'pb-5'
