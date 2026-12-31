import { useEffect } from 'react'

import {
  parseSomaCaseDeepLink,
  somaCaseDeepLinkUrl,
  type SomaCaseDeepLinkEvent
} from '../../../../shared/soma-case-deep-link'
import { useNavigationStore } from '@/stores/navigation-store'

import { useSomaCaseDeepLinkStore } from './soma-case-deep-link-store'
import { isSomaCaseStoreEnabled } from './soma-case-store-gate'
import { useSomaNavigationStore } from './soma-navigation-store'

const acceptDeepLink = (event: SomaCaseDeepLinkEvent | undefined): void => {
  if (!event || typeof event.url !== 'string') return

  // Main only forwards parsed routes, but the renderer still treats IPC as a data boundary. Parse
  // again, require the payload to agree with its canonical URL, and never use an unknown route to
  // synthesize a case card. The case store catalog remains the only existence authority.
  const parsed = parseSomaCaseDeepLink(event.url)
  if (!parsed.ok) return
  if (parsed.value.caseId !== event.caseId || parsed.value.version !== event.version) return

  // The public flag is the product gate. A queued OS deep link must not reopen a hidden store or
  // leave a pending card in memory when the feature is off. Fail closed if config cannot be read.
  const commerce = window.api?.somaCommerce
  if (!commerce?.getPublicConfig) return
  void commerce
    .getPublicConfig()
    .then((config) => {
      if (!isSomaCaseStoreEnabled(config)) return
      useSomaCaseDeepLinkStore.getState().enqueue({
        ...parsed.value,
        url: somaCaseDeepLinkUrl(parsed.value)
      })
      useSomaNavigationStore.getState().setPage('cases')
      useNavigationStore.getState().goHome('user')
    })
    .catch(() => undefined)
}

export const SomaCaseDeepLinkBridge = (): null => {
  useEffect(() => {
    const somaCases = window.api?.somaCases
    if (!somaCases?.onDeepLink || !somaCases.reportDeepLinksReady) return

    // Readiness is an acknowledgement, not a timer or a ready-to-show proxy. Subscribe first, then
    // tell main it may flush the FIFO queue, so the first event cannot race listener installation.
    const removeListener = somaCases.onDeepLink(acceptDeepLink)
    somaCases.reportDeepLinksReady()
    return removeListener
  }, [])

  return null
}
