const WIDE_COLLECTIONS_QUERY = '(min-width: 1440px)'

const shouldOpenLiteratureCollectionsByDefault = (
  query: Pick<MediaQueryList, 'matches'> | undefined = typeof window !== 'undefined' &&
  typeof window.matchMedia === 'function'
    ? window.matchMedia(WIDE_COLLECTIONS_QUERY)
    : undefined
): boolean => query?.matches ?? true

export { shouldOpenLiteratureCollectionsByDefault }
