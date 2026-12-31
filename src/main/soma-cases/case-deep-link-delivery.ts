import {
  parseSomaCaseDeepLink,
  somaCaseDeepLinkUrl,
  type SomaCaseDeepLink
} from '../../shared/soma-case-deep-link'

export type SomaCaseDeepLinkDeliveryItem = Readonly<
  SomaCaseDeepLink & {
    url: string
  }
>

export type SomaCaseDeepLinkDeliveryListener = (item: SomaCaseDeepLinkDeliveryItem) => void

export type SomaCaseDeepLinkDeliveryEnqueueResult = Readonly<{
  accepted: readonly SomaCaseDeepLinkDeliveryItem[]
  delivered: readonly SomaCaseDeepLinkDeliveryItem[]
  duplicates: number
  rejected: number
}>

export type SomaCaseDeepLinkDelivery = Readonly<{
  enqueueFromArgv(argv: readonly string[]): SomaCaseDeepLinkDeliveryEnqueueResult
  pending(): readonly SomaCaseDeepLinkDeliveryItem[]
  flush(): readonly SomaCaseDeepLinkDeliveryItem[]
  markReady(): readonly SomaCaseDeepLinkDeliveryItem[]
  markUnready(): void
  isReady(): boolean
  subscribe(listener: SomaCaseDeepLinkDeliveryListener): () => void
}>

const CASE_ARGUMENT_PREFIX = /^soma:\/\/case\//iu

const createItem = (value: SomaCaseDeepLink): SomaCaseDeepLinkDeliveryItem =>
  Object.freeze({ ...value, url: somaCaseDeepLinkUrl(value) })

const hasUnsafeRawCasePath = (match: RegExpExecArray, candidate: string): boolean => {
  const rawPath = candidate.slice(match[0].length).split(/[?#]/u, 1)[0] ?? ''
  if (!rawPath || rawPath.includes('/') || rawPath.includes('\\')) return true

  let decoded: string
  try {
    decoded = decodeURIComponent(rawPath)
  } catch {
    return true
  }
  return (
    decoded === '.' ||
    decoded === '..' ||
    decoded.includes('/') ||
    decoded.includes('\\') ||
    /[\u0000-\u001f\u007f]/u.test(decoded)
  )
}

export const createSomaCaseDeepLinkDelivery = (): SomaCaseDeepLinkDelivery => {
  const pendingItems: SomaCaseDeepLinkDeliveryItem[] = []
  const seenUrls = new Set<string>()
  const listeners = new Set<SomaCaseDeepLinkDeliveryListener>()
  let ready = false

  const emit = (item: SomaCaseDeepLinkDeliveryItem): void => {
    for (const listener of [...listeners]) listener(item)
  }

  const flush = (): readonly SomaCaseDeepLinkDeliveryItem[] => {
    if (!ready) return Object.freeze([])

    const delivered: SomaCaseDeepLinkDeliveryItem[] = []
    while (pendingItems.length > 0) {
      const item = pendingItems[0]!
      emit(item)
      pendingItems.shift()
      delivered.push(item)
    }
    return Object.freeze(delivered)
  }

  const markReady = (): readonly SomaCaseDeepLinkDeliveryItem[] => {
    ready = true
    return flush()
  }

  // A new top-level document or a dead render process replaces the listener that acknowledged the
  // previous handshake. Stop emitting immediately so links arriving during reload are queued until
  // the replacement renderer proves it has subscribed.
  const markUnready = (): void => {
    ready = false
  }

  const enqueueFromArgv = (argv: readonly string[]): SomaCaseDeepLinkDeliveryEnqueueResult => {
    const accepted: SomaCaseDeepLinkDeliveryItem[] = []
    const delivered: SomaCaseDeepLinkDeliveryItem[] = []
    let duplicates = 0
    let rejected = 0

    for (const argument of argv) {
      if (typeof argument !== 'string') continue
      const candidate = argument.trim()
      const prefix = CASE_ARGUMENT_PREFIX.exec(candidate)
      if (!prefix) continue
      if (hasUnsafeRawCasePath(prefix, candidate)) {
        rejected += 1
        continue
      }

      const parsed = parseSomaCaseDeepLink(candidate)
      if (!parsed.ok) {
        rejected += 1
        continue
      }

      const item = createItem(parsed.value)
      if (seenUrls.has(item.url)) {
        duplicates += 1
        continue
      }

      seenUrls.add(item.url)
      accepted.push(item)
      if (ready) {
        emit(item)
        delivered.push(item)
      } else {
        pendingItems.push(item)
      }
    }

    return Object.freeze({
      accepted: Object.freeze(accepted),
      delivered: Object.freeze(delivered),
      duplicates,
      rejected
    })
  }

  const pending = (): readonly SomaCaseDeepLinkDeliveryItem[] => Object.freeze([...pendingItems])

  const isReady = (): boolean => ready

  const subscribe = (listener: SomaCaseDeepLinkDeliveryListener): (() => void) => {
    if (typeof listener !== 'function') {
      throw new TypeError('A Soma case deep link delivery listener is required.')
    }
    listeners.add(listener)
    return () => {
      listeners.delete(listener)
    }
  }

  return Object.freeze({
    enqueueFromArgv,
    pending,
    flush,
    markReady,
    markUnready,
    isReady,
    subscribe
  })
}
