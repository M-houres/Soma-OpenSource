import {
  AlertTriangle,
  BellRing,
  ExternalLink,
  LoaderCircle,
  RefreshCw,
  ShieldAlert,
  X
} from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import * as Dialog from '@/components/ui/dialog'
import {
  dialogDescriptionClassName,
  dialogHeaderClassName,
  dialogOverlayClassName,
  dialogPanelClassName,
  dialogTitleClassName
} from '@/components/ui/dialog-chrome'
import { cn } from '@/lib/utils'
import { safeExternalHttpUrl } from '@/lib/safe-external-url'

import type { SomaCommerceAnnouncement } from '../../../../shared/soma-commerce'
import type { SomaAnnouncementStatus } from './soma-account-gate-context'
import { somaCommerceOperationsError } from './soma-commerce-errors'

const ANNOUNCEMENT_REFRESH_INTERVAL_MS = 6 * 60_000

const formatDate = (value: string, locale: string): string =>
  new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(
    new Date(value)
  )

const announcementIcon = (level: SomaCommerceAnnouncement['level']): React.JSX.Element => {
  if (level === 'critical') return <ShieldAlert className="size-4" aria-hidden="true" />
  if (level === 'warning') return <AlertTriangle className="size-4" aria-hidden="true" />
  return <BellRing className="size-4" aria-hidden="true" />
}

const announcementTone = (level: SomaCommerceAnnouncement['level']): string => {
  if (level === 'critical') {
    return 'border-destructive/30 bg-destructive/[0.045] text-destructive'
  }
  if (level === 'warning') {
    return 'border-amber-500/30 bg-amber-500/[0.06] text-amber-800 dark:text-amber-200'
  }
  return 'border-sky-500/25 bg-sky-500/[0.045] text-sky-900 dark:text-sky-100'
}

const AnnouncementLink = ({
  url,
  label
}: {
  url: string | null
  label: string
}): React.JSX.Element | null => {
  const href = safeExternalHttpUrl(url)
  if (!href) return null
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
    >
      {label}
      <ExternalLink className="size-3" aria-hidden="true" />
    </a>
  )
}

const PendingAnnouncement = ({ item }: { item: SomaCommerceAnnouncement }): React.JSX.Element => {
  const { t } = useTranslation()
  return (
    <article
      data-testid="soma-announcement-popup"
      className={cn('rounded-xl border p-5', announcementTone(item.level))}
    >
      <div className="flex items-start gap-3">
        <span className="mt-0.5 shrink-0">{announcementIcon(item.level)}</span>
        <div className="min-w-0 flex-1">
          <h2 className="text-base font-semibold text-text-000">{item.title}</h2>
          <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-text-200">{item.message}</p>
          <div className="mt-3 flex flex-wrap items-center gap-3 text-xs text-text-300">
            <AnnouncementLink url={item.linkUrl} label={t('Learn more')} />
          </div>
        </div>
      </div>
    </article>
  )
}

export const SomaAnnouncementsDialog = ({
  open,
  authenticated,
  autoPopupSuppressed = false,
  onOpenChange,
  onStatusChange
}: {
  open: boolean
  authenticated: boolean
  autoPopupSuppressed?: boolean
  onOpenChange: (open: boolean) => void
  onStatusChange?: (status: SomaAnnouncementStatus) => void
}): React.JSX.Element => {
  const { t, i18n } = useTranslation()
  const showServerMessage = i18n.language.startsWith('zh')
  const [items, setItems] = useState<SomaCommerceAnnouncement[]>([])
  const [loading, setLoading] = useState(false)
  const [loadError, setLoadError] = useState(false)
  const [error, setError] = useState<string>()
  const [dismissing, setDismissing] = useState<string>()
  const [closing, setClosing] = useState(false)
  const [popupOpen, setPopupOpen] = useState(false)
  const [locallyAcknowledged, setLocallyAcknowledged] = useState<ReadonlySet<string>>(
    () => new Set()
  )
  const itemsRef = useRef<SomaCommerceAnnouncement[]>([])
  const acknowledgedRef = useRef<ReadonlySet<string>>(locallyAcknowledged)
  const lastVersionRef = useRef<string | undefined>(undefined)
  const refreshSequenceRef = useRef(0)
  const boardOpenRef = useRef(open)

  useEffect(() => {
    boardOpenRef.current = open
  }, [open])

  const replaceItems = useCallback((next: SomaCommerceAnnouncement[]): void => {
    itemsRef.current = next
    setItems(next)
  }, [])

  const acknowledgeLocally = useCallback((announcementId: string): ReadonlySet<string> => {
    const next = new Set(acknowledgedRef.current)
    next.add(announcementId)
    acknowledgedRef.current = next
    setLocallyAcknowledged(next)
    return next
  }, [])

  const refresh = useCallback(
    async (force = false): Promise<void> => {
      if (!authenticated) return
      const listAnnouncements = window.api?.somaCommerce?.listAnnouncements
      const getAnnouncementVersion = window.api?.somaCommerce?.getAnnouncementVersion
      if (typeof listAnnouncements !== 'function') {
        if (boardOpenRef.current) {
          setItems([])
          itemsRef.current = []
          setError(t('Announcements are unavailable in this build.'))
        }
        return
      }

      const requestSequence = ++refreshSequenceRef.current
      if (boardOpenRef.current) {
        setLoading(true)
        setError(undefined)
      }
      try {
        let version: string | undefined
        if (typeof getAnnouncementVersion === 'function') {
          try {
            version = (await getAnnouncementVersion()).version
          } catch {
            // Older operations deployments do not expose the version route. The list response is
            // still authoritative, so fall through instead of blocking announcements.
          }
        }
        if (requestSequence !== refreshSequenceRef.current) return
        if (!force && version !== undefined && version === lastVersionRef.current) return

        const nextItems = await listAnnouncements()
        if (requestSequence !== refreshSequenceRef.current) return
        lastVersionRef.current = version
        replaceItems(nextItems)
        setLoadError(false)
        const hasPending = nextItems.some(
          (item) => !item.dismissed && !acknowledgedRef.current.has(item.id)
        )
        if (hasPending && !boardOpenRef.current) setPopupOpen(true)
        if (boardOpenRef.current) setError(undefined)
      } catch (loadError) {
        if (requestSequence !== refreshSequenceRef.current) return
        setLoadError(true)
        if (boardOpenRef.current) {
          setError(somaCommerceOperationsError(loadError, t, showServerMessage))
        }
      } finally {
        if (requestSequence === refreshSequenceRef.current) setLoading(false)
      }
    },
    [authenticated, replaceItems, showServerMessage, t]
  )

  useEffect(() => {
    if (!authenticated) {
      ++refreshSequenceRef.current
      lastVersionRef.current = undefined
      acknowledgedRef.current = new Set()
      return
    }

    const initialRefresh = window.setTimeout(() => void refresh(), 0)
    const onFocus = (): void => void refresh()
    const onVisibilityChange = (): void => {
      if (document.visibilityState === 'visible') void refresh()
    }
    window.addEventListener('focus', onFocus)
    document.addEventListener('visibilitychange', onVisibilityChange)
    const interval = window.setInterval(() => void refresh(), ANNOUNCEMENT_REFRESH_INTERVAL_MS)
    return () => {
      ++refreshSequenceRef.current
      window.clearTimeout(initialRefresh)
      window.removeEventListener('focus', onFocus)
      document.removeEventListener('visibilitychange', onVisibilityChange)
      window.clearInterval(interval)
    }
  }, [authenticated, refresh])

  useEffect(() => {
    if (!open) return
    const timer = window.setTimeout(() => void refresh(true), 0)
    return () => window.clearTimeout(timer)
  }, [open, refresh])

  const pendingItems = (authenticated ? items : []).filter(
    (item) => !item.dismissed && !locallyAcknowledged.has(item.id)
  )

  useEffect(() => {
    onStatusChange?.({
      unreadCount: authenticated ? pendingItems.length : 0,
      state: authenticated ? (loadError ? 'error' : loading ? 'loading' : 'ready') : 'ready'
    })
  }, [authenticated, loadError, loading, onStatusChange, pendingItems.length])

  const currentAnnouncement = pendingItems[0]
  const popupVisible =
    popupOpen && !open && !autoPopupSuppressed && currentAnnouncement !== undefined

  const closePopup = useCallback(async (): Promise<void> => {
    const current = pendingItems[0]
    if (!current) {
      setPopupOpen(false)
      return
    }
    if (closing) return
    // The announcement owner invalidates any in-flight refresh before persisting a close. Without this, a stale list
    // response can restore the just-closed announcement and make it pop up again.
    ++refreshSequenceRef.current
    setError(undefined)

    if (!current.dismissible) {
      const acknowledged = acknowledgeLocally(current.id)
      setPopupOpen(itemsRef.current.some((item) => !item.dismissed && !acknowledged.has(item.id)))
      return
    }

    const dismissAnnouncement = window.api?.somaCommerce?.dismissAnnouncement
    if (typeof dismissAnnouncement !== 'function') {
      setError(t('Announcement close status could not be saved. Try again.'))
      return
    }
    setClosing(true)
    try {
      await dismissAnnouncement(current.id)
      const nextItems = itemsRef.current.map((item) =>
        item.id === current.id ? { ...item, dismissed: true } : item
      )
      replaceItems(nextItems)
      setPopupOpen(
        nextItems.some((item) => !item.dismissed && !acknowledgedRef.current.has(item.id))
      )
    } catch {
      setError(t('Announcement close status could not be saved. Try again.'))
    } finally {
      setClosing(false)
    }
  }, [acknowledgeLocally, closing, pendingItems, replaceItems, t])

  const dismissFromBoard = async (announcementId: string): Promise<void> => {
    const dismissAnnouncement = window.api?.somaCommerce?.dismissAnnouncement
    if (typeof dismissAnnouncement !== 'function') {
      setError(t('Announcement close status could not be saved. Try again.'))
      return
    }
    setDismissing(announcementId)
    setError(undefined)
    try {
      await dismissAnnouncement(announcementId)
      replaceItems(
        itemsRef.current.map((item) =>
          item.id === announcementId ? { ...item, dismissed: true } : item
        )
      )
    } catch {
      setError(t('Announcement close status could not be saved. Try again.'))
    } finally {
      setDismissing(undefined)
    }
  }

  return (
    <>
      <Dialog.Root
        open={popupVisible}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) void closePopup()
        }}
      >
        <Dialog.Portal>
          <Dialog.Overlay className={dialogOverlayClassName} />
          <Dialog.Content
            className={dialogPanelClassName('w-[min(92vw,620px)] overflow-hidden p-0')}
            aria-describedby={undefined}
            onInteractOutside={(event) => event.preventDefault()}
          >
            <div className={dialogHeaderClassName}>
              <div className="flex items-center gap-2">
                <BellRing className="size-4 text-primary" aria-hidden="true" />
                <Dialog.Title className={dialogTitleClassName}>{t('Announcements')}</Dialog.Title>
              </div>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={t('Close')}
                disabled={closing}
                onClick={() => void closePopup()}
              >
                <X className="size-4" aria-hidden="true" />
              </Button>
            </div>
            <div className="max-h-[min(72vh,620px)] overflow-y-auto p-5 [scrollbar-width:thin]">
              {currentAnnouncement ? <PendingAnnouncement item={currentAnnouncement} /> : null}
              {error ? (
                <p role="alert" className="mt-3 text-xs leading-5 text-destructive">
                  {error}
                </p>
              ) : null}
            </div>
            <div className="flex justify-end border-t border-border-300/60 px-5 py-3.5">
              <Button
                data-testid="soma-announcement-popup-close"
                disabled={closing}
                onClick={() => void closePopup()}
              >
                {closing ? (
                  <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />
                ) : null}
                {t('Close')}
              </Button>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      <Dialog.Root
        open={open}
        onOpenChange={(nextOpen) => {
          setPopupOpen(false)
          onOpenChange(nextOpen)
        }}
      >
        <Dialog.Portal>
          <Dialog.Overlay className={dialogOverlayClassName} />
          <Dialog.Content
            data-testid="soma-announcements-board"
            className={dialogPanelClassName('w-[min(92vw,620px)] overflow-hidden p-0')}
            aria-describedby={undefined}
          >
            <div className={dialogHeaderClassName}>
              <div className="flex items-center gap-2">
                <BellRing className="size-4 text-primary" aria-hidden="true" />
                <Dialog.Title className={dialogTitleClassName}>{t('Announcements')}</Dialog.Title>
              </div>
              <div className="flex items-center gap-1">
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={t('Refresh announcements')}
                  disabled={loading}
                  onClick={() => void refresh(true)}
                >
                  <RefreshCw
                    className={cn('size-3.5', loading && 'animate-spin')}
                    aria-hidden="true"
                  />
                </Button>
                <Dialog.Close asChild>
                  <Button variant="ghost" size="icon-sm" aria-label={t('Close')}>
                    <X className="size-4" aria-hidden="true" />
                  </Button>
                </Dialog.Close>
              </div>
            </div>

            <div className="max-h-[min(72vh,620px)] overflow-y-auto p-5 [scrollbar-width:thin]">
              <p className={dialogDescriptionClassName}>
                {t('Product notices and service updates are shown here inside Soma.')}
              </p>

              {error ? (
                <div
                  role="alert"
                  className="mt-4 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2.5 text-sm text-destructive"
                >
                  <p>{error}</p>
                  <Button
                    className="mt-2"
                    variant="outline"
                    size="sm"
                    onClick={() => void refresh(true)}
                  >
                    <RefreshCw className="size-3.5" aria-hidden="true" />
                    {t('Retry')}
                  </Button>
                </div>
              ) : null}

              {loading && items.length === 0 ? (
                <div role="status" className="mt-5 flex items-center gap-2 text-xs text-text-300">
                  <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />
                  {t('Loading announcements...')}
                </div>
              ) : null}

              {!loading && !error && items.length === 0 ? (
                <div className="mt-5 rounded-xl border border-border-300 bg-bg-100/45 px-5 py-10 text-center">
                  <BellRing className="mx-auto size-6 text-text-300/70" aria-hidden="true" />
                  <p className="mt-3 text-sm font-medium text-text-000">{t('No announcements')}</p>
                  <p className="mt-1 text-xs leading-5 text-text-300">
                    {t('New product notices will appear here.')}
                  </p>
                </div>
              ) : null}

              <div className="mt-4 space-y-3">
                {items.map((item) => (
                  <article
                    key={item.id}
                    className={cn(
                      'rounded-xl border p-4',
                      announcementTone(item.level),
                      item.dismissed && 'opacity-65'
                    )}
                  >
                    <div className="flex items-start gap-3">
                      <span className="mt-0.5 shrink-0">{announcementIcon(item.level)}</span>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                          <h3 className="text-sm font-semibold text-text-000">{item.title}</h3>
                          {item.dismissed ? (
                            <span className="rounded-full bg-bg-200/70 px-1.5 py-0.5 text-xs font-medium text-text-300">
                              {t('Dismissed')}
                            </span>
                          ) : null}
                        </div>
                        <p className="mt-1.5 whitespace-pre-wrap text-xs leading-5 text-text-200">
                          {item.message}
                        </p>
                        <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-text-300">
                          <span>{formatDate(item.startsAt, i18n.language)}</span>
                          <AnnouncementLink url={item.linkUrl} label={t('Learn more')} />
                          {item.dismissible && !item.dismissed ? (
                            <button
                              type="button"
                              disabled={dismissing === item.id}
                              onClick={() => void dismissFromBoard(item.id)}
                              className="ml-auto inline-flex items-center gap-1 font-medium text-text-300 outline-none hover:text-text-000 focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
                            >
                              {dismissing === item.id ? (
                                <LoaderCircle className="size-3 animate-spin" aria-hidden="true" />
                              ) : null}
                              {t('Dismiss')}
                            </button>
                          ) : null}
                        </div>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  )
}
