import { LogIn, RefreshCw, Sparkles, X } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import loginResearchBackdrop from '@/assets/login-research-backdrop.webp'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import * as Dialog from '@/components/ui/dialog'
import { dialogPanelClassName, dialogTitleClassName } from '@/components/ui/dialog-chrome'
import { safeExternalHttpUrl } from '@/lib/safe-external-url'
import type { SomaCommerceLoginResult, SomaCommerceStatus } from '../../../../shared/soma-commerce'
import { SomaPhoneSignInForm } from './SomaPhoneSignInForm'
import { useSomaPublicConfig } from './soma-public-config-context'

const isServiceAvailable = (status: SomaCommerceStatus | undefined): boolean =>
  Boolean(status?.configured && status.reachable)

/**
 * Inline signed-out state for places that need an account. It deliberately does not cover the
 * application: callers may keep showing public product content and open the sign-in dialog only
 * when the user chooses an account-backed action.
 */
export const SomaLoginGate = ({
  phase,
  status,
  onSignIn,
  onRetry
}: {
  phase: 'checking' | 'signed-out' | 'unavailable'
  status?: SomaCommerceStatus
  onSignIn: () => void
  onRetry: () => void
}): React.JSX.Element => {
  const { t } = useTranslation()
  const serviceAvailable = isServiceAvailable(status)

  return (
    <Card
      data-testid="soma-signed-out-state"
      className="flex flex-wrap items-center justify-between gap-4 rounded-xl border-border-300/80 bg-bg-000 px-4 py-3.5 shadow-none"
    >
      <div className="flex min-w-0 items-start gap-3">
        <div className="grid size-9 shrink-0 place-items-center rounded-[10px] border border-primary/15 bg-primary/[0.06] text-primary">
          <LogIn className="size-4" aria-hidden="true" />
        </div>
        <div className="min-w-0">
          <p className="text-[13px] font-semibold text-text-000">
            {phase === 'checking' ? t('Checking your Soma account…') : t('Sign in to continue')}
          </p>
          <p className="mt-1 text-xs leading-5 text-text-300">
            {phase === 'checking'
              ? t('You can keep browsing while Soma checks this device.')
              : serviceAvailable
                ? t('Sign in only when you send a message, get a case, or use account features.')
                : t('Account service unavailable')}
          </p>
        </div>
      </div>
      {serviceAvailable && phase !== 'checking' ? (
        <Button type="button" size="sm" className="h-9 px-3.5 text-xs" onClick={onSignIn}>
          {t('Sign in')}
        </Button>
      ) : phase === 'unavailable' ? (
        <Button type="button" variant="outline" size="sm" className="h-9 gap-1.5" onClick={onRetry}>
          <RefreshCw className="size-3.5" aria-hidden="true" />
          {t('Retry')}
        </Button>
      ) : null}
    </Card>
  )
}

/**
 * The only interactive sign-in surface in Soma. Radix owns Escape handling, focus trapping and
 * focus restoration; the form owns SMS delivery, retry cooldown, and error messages.
 */
export const SomaLoginDialog = ({
  open,
  onOpenChange,
  phase,
  status,
  onRetry,
  onSignedIn,
  returnFocusRef
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  phase: 'checking' | 'signed-out' | 'unavailable'
  status?: SomaCommerceStatus
  onRetry: () => void
  onSignedIn: (result: SomaCommerceLoginResult) => void | Promise<void>
  returnFocusRef?: React.RefObject<HTMLElement | null>
}): React.JSX.Element => {
  const { t } = useTranslation()
  const { config } = useSomaPublicConfig()
  const [acceptedTerms, setAcceptedTerms] = useState(false)
  const serviceAvailable = isServiceAvailable(status)
  const termsUrl = safeExternalHttpUrl(config?.site.termsUrl)
  const privacyUrl = safeExternalHttpUrl(config?.site.privacyUrl)

  const handleOpenChange = (next: boolean): void => {
    if (!next) setAcceptedTerms(false)
    onOpenChange(next)
  }

  const agreement = (
    <div className="space-y-2">
      <label className="flex cursor-pointer items-start gap-2.5 text-xs leading-[18px] text-text-300">
        <input
          type="checkbox"
          checked={acceptedTerms}
          onChange={(event) => setAcceptedTerms(event.target.checked)}
          data-testid="soma-login-terms"
          className="mt-0.5 size-3.5 shrink-0 cursor-pointer rounded border-border-300 accent-primary"
        />
        <span>
          {t('I have read and agree to the')}{' '}
          {termsUrl ? (
            <a
              href={termsUrl}
              target="_blank"
              rel="noreferrer"
              className="font-medium text-primary underline underline-offset-2 transition-colors hover:text-primary/80"
            >
              {t('User Agreement')}
            </a>
          ) : (
            <span className="font-medium text-text-200">{t('User Agreement')}</span>
          )}{' '}
          {t('and')}{' '}
          {privacyUrl ? (
            <a
              href={privacyUrl}
              target="_blank"
              rel="noreferrer"
              className="font-medium text-primary underline underline-offset-2 transition-colors hover:text-primary/80"
            >
              {t('Privacy Policy')}
            </a>
          ) : (
            <span className="font-medium text-text-200">{t('Privacy Policy')}</span>
          )}
          .
        </span>
      </label>
    </div>
  )

  return (
    <Dialog.Root open={open} onOpenChange={handleOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 bg-black/45 backdrop-blur-[2px] data-[state=closed]:pointer-events-none data-[state=closed]:animate-out data-[state=open]:animate-in data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0" />
        <Dialog.Content
          data-testid="soma-login-dialog"
          className={dialogPanelClassName(
            'w-[min(94vw,760px)] overflow-hidden p-0 max-sm:max-h-[calc(100svh-1rem)] max-sm:overflow-y-auto sm:h-[520px]'
          )}
          aria-describedby={undefined}
          aria-label={t('Sign in to Soma')}
          onCloseAutoFocus={(event) => {
            const target = returnFocusRef?.current
            if (!target?.isConnected) return
            event.preventDefault()
            target.focus()
          }}
        >
          <div className="grid min-h-full sm:h-full sm:grid-cols-[minmax(0,0.94fr)_minmax(0,1.06fr)]">
            <aside className="relative hidden overflow-hidden border-r border-border-300/65 bg-bg-000 p-8 sm:flex sm:flex-col">
              <img
                src={loginResearchBackdrop}
                alt=""
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 size-full scale-[1.02] object-cover object-[62%_center] opacity-70 saturate-[0.72] dark:opacity-35"
              />
              <div
                className="pointer-events-none absolute inset-0 bg-[linear-gradient(180deg,rgb(248_249_247/0.9)_0%,rgb(248_249_247/0.58)_42%,rgb(248_249_247/0.92)_100%)] dark:bg-[linear-gradient(180deg,rgb(20_24_22/0.88)_0%,rgb(20_24_22/0.58)_42%,rgb(20_24_22/0.92)_100%)]"
                aria-hidden="true"
              />

              <div className="relative flex items-center gap-2.5">
                <span className="grid size-8 place-items-center rounded-[9px] border border-primary/15 bg-bg-000/80 text-primary shadow-sm backdrop-blur">
                  <Sparkles className="size-4" strokeWidth={1.7} aria-hidden="true" />
                </span>
                <span className="font-serif text-xl font-medium tracking-[-0.035em] text-text-000">
                  Soma
                </span>
              </div>

              <div className="relative mt-auto max-w-[276px] pb-2">
                <h2 className="text-[26px] font-semibold leading-[1.2] tracking-[-0.045em] text-text-000">
                  <span className="block">{t('Turn a research question')}</span>
                  <span className="block">{t('into a process you can review.')}</span>
                </h2>
                <p className="mt-4 max-w-[292px] text-[12px] leading-[21px] text-text-200">
                  <span className="block">{t('Name the object, data, and goal.')}</span>
                  <span className="block">
                    {t('Projects and files stay local; sign in only for account features.')}
                  </span>
                </p>
              </div>
            </aside>

            <section className="relative flex min-w-0 flex-col justify-center bg-bg-000 px-6 py-8 sm:px-9">
              <Dialog.Close asChild>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={t('Close')}
                  className="absolute right-3 top-3 text-text-300 hover:text-text-000"
                >
                  <X className="size-4" aria-hidden="true" />
                </Button>
              </Dialog.Close>

              <div className="mx-auto w-full max-w-[330px]">
                <div className="mb-6">
                  <p className="font-serif text-[17px] font-medium tracking-[-0.03em] text-text-000 sm:hidden">
                    Soma
                  </p>
                  <Dialog.Title className={dialogTitleClassName}>
                    {t('Sign in to Soma')}
                  </Dialog.Title>
                  <p className="mt-2 text-xs leading-[19px] text-text-300">
                    {t('Use your phone number. Your workspace stays available while you sign in.')}
                  </p>
                </div>

                {phase === 'checking' ? (
                  <div
                    role="status"
                    className="rounded-lg border border-border-300/80 bg-bg-100/55 px-3 py-3 text-xs text-text-300"
                  >
                    {t('Checking your Soma account…')}
                  </div>
                ) : serviceAvailable ? (
                  <SomaPhoneSignInForm
                    autoFocus
                    submitDisabled={!acceptedTerms}
                    beforeSubmit={agreement}
                    onAuthenticated={onSignedIn}
                  />
                ) : (
                  <div className="space-y-4">
                    <div className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-3.5 text-xs leading-5 text-amber-800 dark:text-amber-200">
                      <p className="font-medium">{t('Account service unavailable')}</p>
                      <p className="mt-1">
                        {t(
                          'Soma could not reach the account service. Sign-in cannot continue until the connection is restored.'
                        )}
                      </p>
                    </div>
                    <Button variant="outline" className="h-10 w-full" onClick={onRetry}>
                      <RefreshCw className="size-4" aria-hidden="true" />
                      {t('Retry')}
                    </Button>
                  </div>
                )}
              </div>
            </section>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
