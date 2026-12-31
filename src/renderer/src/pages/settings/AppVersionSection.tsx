import { InlineNotice } from '@/components/ui/inline-notice'
/* Hallmark · pre-emit critique: P5 H5 E5 S5 R5 V5 */
/* Hallmark · component: Settings About · macrostructure: identity + resource list
 * genre: modern-minimal · theme: Soma Settings
 * states: default · hover · focus · active · disabled · loading · error · success
 * contrast: pass (semantic Settings tokens) · slop: pass
 */
import {
  CircleHelp,
  Download,
  FileText,
  LoaderCircle,
  RefreshCw,
  RotateCcw,
  ShieldAlert
} from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { SomaAppIcon } from '@/components/soma-app-icon'
import { ExternalTextLink } from '@/components/ExternalTextLink'
import { Button } from '@/components/ui/button'
import { useLocaleStore } from '@/stores/locale-store'
import { useSettingsStore } from '@/stores/settings-store'
import { useUpdateStore } from '@/stores/update-store'
import { APP, getDocumentationUrl } from '../../../../shared/app-config'
import { SOMA_MANAGED_MODELS_ONLY } from '@/lib/product-mode'
import { SettingsRow, SettingsSection } from './SettingsLayout'

export type AppVersionSectionPreviewState =
  'default' | 'hover' | 'focus' | 'active' | 'disabled' | 'loading' | 'error' | 'success'

type AppVersionSectionProps = {
  previewState?: AppVersionSectionPreviewState
  customerFacing?: boolean
}

const resourceLinkClassName =
  'group flex min-h-14 w-full gap-3 rounded-lg px-1 py-3 text-foreground no-underline transition-[color,background-color,transform] duration-150 ease-out motion-reduce:transition-none hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50 active:translate-y-px'

const resourceIconClassName =
  'size-5 shrink-0 text-muted-foreground transition-colors duration-150 motion-reduce:transition-none group-hover:text-primary group-focus-visible:text-primary group-[.is-hover]:text-primary group-[.is-focus]:text-primary'

const resourceTitleClassName =
  'block whitespace-nowrap text-sm font-medium transition-transform duration-150 ease-out motion-reduce:transition-none [@media(hover:hover)_and_(pointer:fine)]:translate-y-2.5 [@media(hover:hover)_and_(pointer:fine)]:group-hover:translate-y-0 [@media(hover:hover)_and_(pointer:fine)]:group-focus-visible:translate-y-0 [@media(any-pointer:coarse)]:!translate-y-0 group-[.is-hover]:translate-y-0 group-[.is-focus]:translate-y-0'

const resourceDescriptionClassName =
  'mt-0.5 block text-[13px] leading-5 text-muted-foreground transition-opacity duration-150 ease-out motion-reduce:transition-none [@media(hover:hover)_and_(pointer:fine)]:opacity-0 [@media(hover:hover)_and_(pointer:fine)]:group-hover:opacity-100 [@media(hover:hover)_and_(pointer:fine)]:group-focus-visible:opacity-100 [@media(any-pointer:coarse)]:!opacity-100 group-[.is-hover]:opacity-100 group-[.is-focus]:opacity-100'

// App identity + update control in Settings→General. Reads the shared update store so it stays in
// sync with the external capsule; the update button opens the shared dialog (version + notes +
// download), so the download/confirm UX lives in one place.
const AppVersionSection = ({
  previewState = 'default',
  customerFacing = SOMA_MANAGED_MODELS_ONLY
}: AppVersionSectionProps): React.JSX.Element => {
  const { t } = useTranslation()
  const locale = useLocaleStore((state) => state.locale)
  const appInfo = useUpdateStore((state) => state.appInfo)
  const status = useUpdateStore((state) => state.status)
  const check = useUpdateStore((state) => state.check)
  const openDialog = useUpdateStore((state) => state.openDialog)
  const claude = useSettingsStore((state) => state.claude)
  const claudeManaged = useSettingsStore((state) => state.claudeManaged)

  const version = appInfo?.version ?? status.current
  const isStoreManaged = status.managedByStore === true
  const isChecking = !isStoreManaged && status.state === 'checking'
  const isDownloading = !isStoreManaged && status.state === 'downloading'
  const canCheck = !isChecking && !isDownloading
  const hasUpdate =
    !isStoreManaged &&
    (status.state === 'available' ||
      isDownloading ||
      status.state === 'ready' ||
      // A download/apply failure keeps the known release in status.latest. Keep the update
      // action visible so the dialog (and its manual fallback) can be reopened from Settings.
      (Boolean(status.error) && Boolean(status.latest)))
  const UpdateIcon = isDownloading
    ? LoaderCircle
    : status.state === 'ready'
      ? RefreshCw
      : status.state === 'error'
        ? RotateCcw
        : Download
  const helpPreviewClassName =
    previewState === 'hover'
      ? 'is-hover bg-muted'
      : previewState === 'focus'
        ? 'is-focus ring-3 ring-ring/50'
        : previewState === 'active'
          ? 'translate-y-px'
          : ''

  const statusLine = ((): string => {
    if (isStoreManaged) return t('Updates are managed by Microsoft Store')
    if (status.error) return t('Update check failed')
    switch (status.state) {
      case 'checking':
        return t('Checking for updates…')
      case 'available':
        return t('New version {{version}} is available', { version: status.latest })
      case 'downloading':
        return t('Downloading… {{percent}}%', { percent: status.progress ?? 0 })
      case 'ready':
        return status.applyKind === 'restart'
          ? t('Restart to update')
          : t('Update downloaded — open the installer to finish')
      case 'up-to-date':
        return t('You are on the latest version')
      case 'error':
        return t('Update check failed')
      default:
        return ''
    }
  })()

  return (
    <SettingsSection title={t('About')} aria-label={t('App version')}>
      <SettingsRow
        label={
          <div className="flex min-w-0 items-center gap-3">
            <SomaAppIcon className="size-12 shrink-0 rounded-lg" />
            <div className="min-w-0 flex-1">
              <p className="flex flex-wrap items-baseline gap-x-2">
                <span className="text-sm font-semibold text-foreground">{APP.name}</span>
                <span className="text-xs text-muted-foreground tabular-nums">v{version}</span>
              </p>
              <p className="mt-0.5 text-xs font-normal text-muted-foreground">{APP.copyright}</p>
              {statusLine ? (
                !status.error && status.state !== 'error' ? (
                  <p className="mt-1 text-xs text-muted-foreground" role="status">
                    {statusLine}
                  </p>
                ) : (
                  <InlineNotice level="error" role="alert" className="mt-2">
                    <span>{t('Update check failed')}</span>
                  </InlineNotice>
                )
              ) : null}
              {!customerFacing && claude?.resolvedPath ? (
                <details className="mt-2">
                  <summary className="cursor-pointer text-xs text-muted-foreground">
                    {t('Technical details')}
                  </summary>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {t('Agent runtime')}: {t('Claude Code')}
                    {claude.version ? ' · v' + claude.version : ''}
                    {claudeManaged ? ' · ' + t('Managed') : ''}
                  </p>
                </details>
              ) : null}
            </div>
          </div>
        }
        className="pt-0 sm:grid-cols-[minmax(0,1fr)_auto]"
      >
        {!isStoreManaged ? (
          <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => void check()}
              disabled={!canCheck}
            >
              <RefreshCw
                className={isChecking ? 'size-4 animate-spin' : 'size-4'}
                aria-hidden="true"
              />
              {isChecking ? t('Checking…') : t('Check now')}
            </Button>

            {hasUpdate ? (
              <Button type="button" onClick={() => openDialog()}>
                <UpdateIcon
                  className={
                    isDownloading ? 'size-4 animate-spin motion-reduce:animate-none' : 'size-4'
                  }
                  aria-hidden="true"
                />
                {isDownloading
                  ? t('Downloading {{percent}}%', { percent: status.progress ?? 0 })
                  : status.state === 'ready'
                    ? status.applyKind === 'installer'
                      ? t('Install')
                      : t('Restart to update')
                    : t('Update to {{version}}', { version: status.latest })}
              </Button>
            ) : null}
          </div>
        ) : null}
      </SettingsRow>

      <div>
        <ExternalTextLink
          href={getDocumentationUrl(locale)}
          data-settings-anchor="general.help-center"
          aria-label={t('Open Help Center in your browser')}
          className={`${resourceLinkClassName} ${helpPreviewClassName}`}
        >
          <CircleHelp
            data-slot="about-resource-icon"
            className={resourceIconClassName}
            aria-hidden="true"
          />
          <span className="min-w-0 flex-1">
            <span data-slot="about-resource-title" className={resourceTitleClassName}>
              {t('Help Center')}
            </span>
            <span data-slot="about-resource-description" className={resourceDescriptionClassName}>
              {t('Read setup guides and troubleshooting.')}
            </span>
          </span>
        </ExternalTextLink>

        <ExternalTextLink
          href={APP.links.reportAiContent}
          data-settings-anchor="general.report-ai-content"
          aria-label={t('Report AI-generated content by email')}
          className={resourceLinkClassName}
        >
          <ShieldAlert
            data-slot="about-resource-icon"
            className={resourceIconClassName}
            aria-hidden="true"
          />
          <span className="min-w-0 flex-1">
            <span data-slot="about-resource-title" className={resourceTitleClassName}>
              {t('Report AI-generated content')}
            </span>
            <span data-slot="about-resource-description" className={resourceDescriptionClassName}>
              {t('Flag harmful or inappropriate model output.')}
            </span>
          </span>
        </ExternalTextLink>

        {!customerFacing ? (
          <ExternalTextLink
            href={APP.links.githubReleases}
            aria-label={t('Open release notes in your browser')}
            className={resourceLinkClassName}
          >
            <FileText
              data-slot="about-resource-icon"
              className={resourceIconClassName}
              aria-hidden="true"
            />
            <span className="min-w-0 flex-1">
              <span data-slot="about-resource-title" className={resourceTitleClassName}>
                {t('Release notes')}
              </span>
              <span data-slot="about-resource-description" className={resourceDescriptionClassName}>
                {t('See changes and fixes in every version.')}
              </span>
            </span>
          </ExternalTextLink>
        ) : null}
      </div>
    </SettingsSection>
  )
}

export { AppVersionSection }
