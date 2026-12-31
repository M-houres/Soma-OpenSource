import { storageErrorMessage } from '@/lib/storage-error'
import { X } from 'lucide-react'
import * as AlertDialog from '@/components/ui/alert-dialog'
import { ErrorNotice } from '@/components/error-notice'
import { useRef, useState } from 'react'
import { Trans, useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { CardContent, CardDescription, CardFooter, CardHeader } from '@/components/ui/card'
import {
  dialogBodyClassName,
  dialogCloseButtonClassName,
  dialogDescriptionClassName,
  dialogFooterClassName,
  dialogHeaderClassName,
  dialogOverlayClassName,
  dialogPanelClassName,
  dialogTitleClassName
} from '@/components/ui/dialog-chrome'
import { Separator } from '@/components/ui/separator'
import type { StorageInfo, DataRootSelection } from '../../../../shared/storage'
import { DataRootWarning } from '@/components/DataRootWarning'
import { onboardingErrorMessage } from './onboarding-error'

type LocationStepProps = {
  // Fetched once by the wizard shell up front, so this step has the default location to show.
  dataRootInfo: StorageInfo | null
  dataRootError: string | undefined
  locationDraft: LocationDraft
  onLocationDraftChange: (draft: LocationDraft) => void
  relaunchError: string | undefined
  onRelaunchErrorChange: (error: string | undefined) => void
  onRetryDataRootInfo: () => void
  onInteractionStart: () => void
  onBack: () => void
  onContinue: () => void
  isResolvingDefaultLocation: boolean
  // Relaunch replaces the whole wizard with a bare "Setting up…" screen, so the flag lives in the
  // shell and this step only reports it.
  setIsRelaunching: (value: boolean) => void
}

type LocationDraft = {
  chosenDataRoot: string
  chosenKind: 'move' | 'adopt' | null
  selection?: DataRootSelection
  // Free bytes reported by the most recent inspectDataRoot call for a custom location. Optional so
  // callers that only track the default location keep the existing shape.
  availableBytes?: number
}

const CLOUD_SYNCED_PATH_PATTERN =
  /(?:onedrive|dropbox|google\s*drive|google-drive|icloud|nutstore|jianguoyun|baidu\s*sync|baidusync|百度网盘|坚果云|微云|weiyun|阿里云盘|aliyun\s*drive|夸克网盘|夸克云盘|华为云空间|华为云盘|huawei\s*cloud|移动云盘|天翼云盘|189\.cn|123云盘|123pan|迅雷云盘|synology\s*drive|nextcloud|pcloud|box\.com)/i
const MIN_RECOMMENDED_FREE_BYTES = 6 * 1024 * 1024 * 1024
const WINDOWS_LONG_DATA_PATH = 80

const formatAvailableSpace = (bytes: number): string =>
  bytes >= 1024 * 1024 * 1024
    ? `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} GB`
    : `${Math.max(1, Math.round(bytes / (1024 * 1024)))} MB`

const isCloudSyncedPath = (path: string): boolean => CLOUD_SYNCED_PATH_PATTERN.test(path)
const isNetworkPath = (path: string): boolean => /^\\\\/.test(path)
// Early storage step: pick where large data lives, then either continue with the current default or
// confirm a restart that activates a custom root before runtime installation. Only `dataRoot` is
// ever touched here — the config root (settings, sessions, db, claude, skills) stays fixed.
const LocationStep = ({
  dataRootInfo,
  dataRootError,
  locationDraft,
  onLocationDraftChange,
  relaunchError,
  onRelaunchErrorChange,
  onRetryDataRootInfo,
  onInteractionStart,
  onBack,
  onContinue,
  isResolvingDefaultLocation,
  setIsRelaunching
}: LocationStepProps): React.JSX.Element => {
  const { t } = useTranslation()
  const { chosenDataRoot, chosenKind } = locationDraft
  const selectedPath = chosenDataRoot || dataRootInfo?.dataRoot || ''
  const selectedAvailableBytes = chosenDataRoot
    ? locationDraft.availableBytes
    : dataRootInfo?.availableBytes
  const advisories: string[] = []
  if (
    selectedAvailableBytes !== undefined &&
    selectedAvailableBytes < MIN_RECOMMENDED_FREE_BYTES
  ) {
    advisories.push(
      t(
        'This drive is low on free space. The Python environment needs about 1.5 GB and the R environment about 3 GB. Choose a location with at least 6 GB free.'
      )
    )
  }
  if (isCloudSyncedPath(selectedPath)) {
    advisories.push(
      t(
        'This folder is synced by a cloud drive. Sync tools can lock files or interrupt long analyses. Choose a local folder instead, for example D:\\Soma.'
      )
    )
  }
  if (isNetworkPath(selectedPath)) {
    advisories.push(
      t(
        'This folder is on a network location. Network folders can be slow or disconnect during analysis. Choose a local folder instead, for example D:\\Soma.'
      )
    )
  }
  if (
    window.api.platform === 'win32' &&
    selectedPath.length > WINDOWS_LONG_DATA_PATH
  ) {
    advisories.push(
      t(
        'This path is long. Windows may fail to create the analysis environment. Choose a shorter folder, for example D:\\Soma.'
      )
    )
  }
  const isLoadingDefaultLocation = isResolvingDefaultLocation && dataRootInfo === null
  const [locationError, setLocationError] = useState<string | undefined>(undefined)
  const [confirmRestart, setConfirmRestart] = useState(false)
  const requestInFlightRef = useRef(false)
  const [requestInFlight, setRequestInFlight] = useState(false)

  const runExclusive = async (request: () => Promise<void>): Promise<void> => {
    if (requestInFlightRef.current) return

    requestInFlightRef.current = true
    setRequestInFlight(true)
    try {
      await request()
    } finally {
      requestInFlightRef.current = false
      setRequestInFlight(false)
    }
  }

  const handleBrowseLocation = async (): Promise<void> => {
    onInteractionStart()
    await runExclusive(async () => {
      setLocationError(undefined)
      try {
        const picked = await window.api.storage.pickDirectory()
        if (!picked) return

        const result = await window.api.storage.inspectDataRoot(picked)
        if (result.kind !== 'move' && result.kind !== 'adopt') {
          setLocationError(
            storageErrorMessage(result.error, t) ?? t('The selected folder is not usable.')
          )
          return
        }

        onLocationDraftChange({
          chosenDataRoot: result.dataRoot,
          chosenKind: result.kind,
          selection: result.selection,
          availableBytes: result.targetAvailableBytes
        })
        onRelaunchErrorChange(undefined)
      } catch (error) {
        setLocationError(
          onboardingErrorMessage(error, t('Could not choose the data location. Try again.'))
        )
      }
    })
  }

  const handleResetLocation = (): void => {
    if (requestInFlightRef.current) return

    onLocationDraftChange({
      chosenDataRoot: '',
      chosenKind: null,
      availableBytes: dataRootInfo?.availableBytes
    })
    onRelaunchErrorChange(undefined)
    setLocationError(undefined)
  }

  const handleContinueLocation = (): void => {
    if (requestInFlightRef.current) return

    if (chosenDataRoot) {
      setConfirmRestart(true)
    } else {
      onRelaunchErrorChange(undefined)
      onContinue()
    }
  }

  const handleKeepDefault = (): void => {
    setConfirmRestart(false)
    onLocationDraftChange({
      chosenDataRoot: '',
      chosenKind: null,
      availableBytes: dataRootInfo?.availableBytes
    })
    onRelaunchErrorChange(undefined)
    setLocationError(undefined)
    onContinue()
  }

  const handleRestart = async (): Promise<void> => {
    await runExclusive(async () => {
      setConfirmRestart(false)
      onRelaunchErrorChange(undefined)
      setIsRelaunching(true)

      // Onboarding is intentionally still incomplete. The persisted custom dataRoot is the resume
      // signal after relaunch, and the wizard continues at Agent before finishing at Notebook.
      try {
        const result = await window.api.storage.setDataRootAndRelaunch(
          chosenDataRoot,
          false,
          locationDraft.selection
        )
        if (result.ok) return

        // The app is not relaunching; the gate was never flipped, so we're still on the wizard -
        // surface the error here and let the user retry or fall back to Keep default.
        setIsRelaunching(false)
        onRelaunchErrorChange(
          storageErrorMessage(result.error, t) ?? 'Could not restart to apply the new location.'
        )
      } catch (error) {
        setIsRelaunching(false)
        onRelaunchErrorChange(
          onboardingErrorMessage(error, 'Could not restart to apply the new location.')
        )
      }
    })
  }

  return (
    <>
      <CardHeader className="gap-1 rounded-t-lg px-4 py-5 sm:px-6">
        <h2 tabIndex={-1} className="text-[15px] font-semibold">
          {t('Where should Soma store your data?')}
        </h2>
        <CardDescription className="text-xs leading-5">
          {t(
            'Large files (artifacts, notebooks, environments) go here. Your settings and history always stay in the default location. You can change this later in Settings.'
          )}
        </CardDescription>
      </CardHeader>
      <Separator className="bg-border-200" />

      <CardContent className="flex-1 px-4 py-5 sm:px-6">
        <section
          aria-label={t('Choose data location')}
          aria-busy={requestInFlight || isResolvingDefaultLocation}
          className="space-y-5"
        >
          {dataRootError ? (
            <ErrorNotice
              role="alert"
              tone="amber"
              title={t('Could not load the default data location:')}
              description={dataRootError}
              primaryButton={{
                label: t('Retry'),
                onClick: onRetryDataRootInfo,
                disabled: requestInFlight
              }}
            />
          ) : null}

          {relaunchError ? (
            <ErrorNotice
              role="alert"
              tone="amber"
              title={t('Could not finish setting up storage:')}
              description={`${t(relaunchError)} ${t('You can retry or keep the default location.')}`}
            />
          ) : null}

          <div className="rounded-xl border border-border-200 p-4">
            <span className="text-xs font-medium text-text-000">{t('Location')}</span>
            <div className="mt-1 flex flex-col items-stretch gap-2 sm:flex-row sm:items-center">
              <p
                aria-label={t('Data location path')}
                className="min-w-0 flex-1 truncate rounded-lg border border-border-200 bg-bg-000 px-2.5 py-1.5 font-mono text-xs"
              >
                {chosenDataRoot || dataRootInfo?.dataRoot || ''}
              </p>
              <button
                type="button"
                onClick={() => void handleBrowseLocation()}
                disabled={requestInFlight}
                className="inline-flex shrink-0 items-center justify-center rounded-lg border border-border-200 px-3 py-1.5 text-sm font-medium text-text-000 transition-colors hover:bg-bg-10"
              >
                {t('Browse…')}
              </button>
            </div>

            {selectedAvailableBytes !== undefined ? (
              <p className="mt-2 text-xs text-text-100">
                {t('Available space: {{size}}', {
                  size: formatAvailableSpace(selectedAvailableBytes)
                })}
              </p>
            ) : null}

            {advisories.length > 0 ? (
              <ul
                className="mt-2 space-y-1 text-xs leading-5 text-text-100"
                role="status"
                aria-live="polite"
              >
                {advisories.map((advisory) => (
                  <li key={advisory} className="flex gap-2">
                    <span
                      className="mt-2 size-1 shrink-0 rounded-full bg-amber-500"
                      aria-hidden="true"
                    />
                    <span>{advisory}</span>
                  </li>
                ))}
              </ul>
            ) : null}

            {chosenDataRoot ? (
              <p className="mt-2 text-xs text-text-100">
                {/* Trans keeps the path's mono styling and the reset button inline while letting each
                    locale place them where its own word order needs them. */}
                <Trans
                  i18nKey="Your data will be stored in <path>{{path}}</path>. Soma will restart to set this up. <reset>Use default location instead</reset>"
                  values={{ path: chosenDataRoot }}
                  components={{
                    path: <span className="font-mono" />,
                    reset: (
                      <button
                        type="button"
                        onClick={handleResetLocation}
                        disabled={requestInFlight}
                        className="underline underline-offset-2 hover:text-text-000"
                      />
                    )
                  }}
                />
              </p>
            ) : null}

            {chosenKind === 'adopt' ? (
              <p className="mt-2 text-xs text-text-100">
                {t(
                  'This folder already contains Soma data — it will be used as-is (nothing is moved).'
                )}
              </p>
            ) : null}

            {locationError ? (
              <p className="mt-2 text-xs text-destructive" role="alert">
                {locationError}
              </p>
            ) : null}
          </div>

          <DataRootWarning />
        </section>
      </CardContent>
      <CardFooter className="mt-auto justify-end gap-2 rounded-b-lg border-border-200 bg-bg-10 px-4 py-3 sm:px-6">
        <Button type="button" variant="outline" onClick={onBack} disabled={requestInFlight}>
          {t('Back', { context: 'step' })}
        </Button>
        <Button
          type="button"
          onClick={handleContinueLocation}
          disabled={requestInFlight || isLoadingDefaultLocation}
          className="px-4"
        >
          {t('Continue')}
        </Button>
      </CardFooter>

      <AlertDialog.Root open={confirmRestart} onOpenChange={setConfirmRestart}>
        <AlertDialog.Portal>
          <AlertDialog.Overlay className={dialogOverlayClassName} />
          <AlertDialog.Content
            className={dialogPanelClassName('w-[min(420px,calc(100vw-2rem))] p-0')}
          >
            <div className={dialogHeaderClassName}>
              <div className="min-w-0">
                <AlertDialog.Title className={dialogTitleClassName}>
                  {t('Restart to set up your data?')}
                </AlertDialog.Title>
              </div>
              <AlertDialog.Cancel asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label={t('Close')}
                  disabled={requestInFlight}
                  className={dialogCloseButtonClassName}
                >
                  <X className="size-4" aria-hidden="true" />
                </Button>
              </AlertDialog.Cancel>
            </div>

            <div className={dialogBodyClassName}>
              <AlertDialog.Description className={dialogDescriptionClassName}>
                <Trans
                  i18nKey="Soma will restart to set up your data at <path>{{path}}</path>."
                  values={{ path: chosenDataRoot }}
                  components={{ path: <span className="font-mono" /> }}
                />
              </AlertDialog.Description>
            </div>

            <div className={dialogFooterClassName}>
              <AlertDialog.Cancel asChild>
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleKeepDefault}
                  disabled={requestInFlight}
                >
                  {t('Keep default')}
                </Button>
              </AlertDialog.Cancel>
              <AlertDialog.Action asChild>
                <Button
                  type="button"
                  onClick={() => void handleRestart()}
                  disabled={requestInFlight}
                >
                  {t('Restart')}
                </Button>
              </AlertDialog.Action>
            </div>
          </AlertDialog.Content>
        </AlertDialog.Portal>
      </AlertDialog.Root>
    </>
  )
}

export { LocationStep }
export type { LocationDraft }
