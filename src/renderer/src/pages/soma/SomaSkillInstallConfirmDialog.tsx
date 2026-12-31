import { AlertTriangle } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import * as Dialog from '@/components/ui/dialog'
import { formatByteSize } from '@/lib/utils'
import {
  dialogBodyClassName,
  dialogFooterClassName,
  dialogHeaderClassName,
  dialogOverlayClassName,
  dialogPanelClassName,
  dialogTitleClassName
} from '@/components/ui/dialog-chrome'

export type SomaSkillInstallSource = 'bundled' | 'marketplace' | 'package'

export type SomaSkillInstallConfirmRequest = {
  name: string
  source: SomaSkillInstallSource
  /** Number of Skills this run will install. Also drives the progress denominator. */
  count?: number
  /** Total Skills in the selected package, when different from the number still missing. */
  packageSkillCount?: number
  /** Declared Skills that this build's catalog cannot resolve. */
  missingSkillCount?: number
  sizeBytes?: number
  estimatedSeconds?: number
  showProgress?: boolean
  phase?: 'confirm' | 'installing'
  completed?: number
  currentName?: string
}

export type SomaSkillInstallProgress = {
  completed: number
  total: number
  currentName?: string
}

export const SomaSkillInstallConfirmDialog = ({
  request,
  onCancel,
  onConfirm
}: {
  request?: SomaSkillInstallConfirmRequest
  onCancel: () => void
  onConfirm: () => void
}): React.JSX.Element => {
  const { t } = useTranslation()
  const sourceLabel =
    request?.source === 'bundled'
      ? t('Included with Soma')
      : request?.source === 'package'
        ? t('Skill package')
        : t('Soma Cloud')
  const installing = request?.phase === 'installing'
  const total = request?.count ?? 0
  const displaySkillCount = request?.packageSkillCount ?? request?.count
  const missingSkillCount = request?.missingSkillCount ?? 0
  const packageTotal = request?.packageSkillCount ?? total + missingSkillCount
  const completed = request?.completed ?? 0
  const size = formatByteSize(request?.sizeBytes)
  const percent = total > 0 ? Math.min(100, Math.round((completed / total) * 100)) : 0

  return (
    <Dialog.Root
      open={Boolean(request)}
      onOpenChange={(open) => {
        // While a package is installing, Escape or an outside click must not hide the
        // progress and leave the user believing the install was cancelled.
        if (!open && !installing) onCancel()
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className={dialogOverlayClassName} />
        <Dialog.Content
          data-testid="soma-skill-install-confirm"
          aria-modal="true"
          className={dialogPanelClassName('w-[min(460px,calc(100vw-2rem))] p-0')}
        >
          <div className={dialogHeaderClassName}>
            <Dialog.Title className={dialogTitleClassName}>{t('Install')}</Dialog.Title>
          </div>
          <div className={dialogBodyClassName + ' space-y-3'}>
            <p className="text-[15px] font-medium text-text-000">{request?.name}</p>
            <p className="text-[12px] text-text-200">
              {sourceLabel}
              {displaySkillCount ? ' · ' + displaySkillCount + ' ' + t('Skills') : ''}
            </p>
            {request?.packageSkillCount &&
            request.count &&
            request.packageSkillCount > request.count ? (
              <p className="text-xs leading-5 text-text-300">
                {t('Only Skills that are not installed yet will be downloaded.')}
              </p>
            ) : null}
            {missingSkillCount > 0 ? (
              <div
                data-testid="skill-install-missing"
                className="flex gap-2.5 rounded-lg border border-amber-500/30 bg-amber-500/[0.06] px-3 py-2.5 text-amber-800 dark:text-amber-200"
              >
                <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                <div className="min-w-0 space-y-0.5">
                  <p className="text-xs font-semibold leading-5">
                    {t('Some Skills are missing from this package')}
                  </p>
                  <p className="text-xs leading-5 opacity-90">
                    {t(
                      '{{missing}} of {{total}} Skills are unavailable in this version. Only the other {{available}} will be installed.',
                      {
                        missing: missingSkillCount,
                        total: packageTotal,
                        available: total
                      }
                    )}
                  </p>
                </div>
              </div>
            ) : null}
            {installing ? (
              <div data-testid="skill-install-progress" className="space-y-2">
                <div className="flex items-center justify-between text-xs text-text-200">
                  <span className="truncate">{request?.currentName ?? t('Installing…')}</span>
                  <span className="ml-3 shrink-0 tabular-nums">
                    {t('{{current}} of {{total}}', { current: completed, total })}
                  </span>
                </div>
                <div
                  className="h-1.5 w-full overflow-hidden rounded-full bg-bg-300"
                  role="progressbar"
                  aria-label={t('Installation status')}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={percent}
                >
                  <div
                    className="h-full origin-left rounded-full bg-primary transition-transform duration-150 ease-out motion-reduce:transition-none"
                    style={{ transform: `scaleX(${percent / 100})` }}
                  />
                </div>
              </div>
            ) : (
              <>
                {size || request?.estimatedSeconds ? (
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs tabular-nums text-text-200">
                    {size ? (
                      <span>
                        {t('Size')}: {size}
                      </span>
                    ) : null}
                    {request?.estimatedSeconds ? (
                      <span>
                        {t('Estimated time')}:{' '}
                        {t('About {{seconds}} sec', { seconds: request.estimatedSeconds })}
                      </span>
                    ) : null}
                  </div>
                ) : null}
              </>
            )}
          </div>
          {installing ? null : (
            <div className={dialogFooterClassName + ' justify-end gap-2'}>
              <Button
                type="button"
                variant="outline"
                size="sm"
                data-testid="skill-install-cancel"
                onClick={onCancel}
              >
                {t('Cancel')}
              </Button>
              <Button
                type="button"
                size="sm"
                data-testid="skill-install-confirm"
                onClick={onConfirm}
              >
                {missingSkillCount > 0 ? t('Install available Skills') : t('Install')}
              </Button>
            </div>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

// eslint-disable-next-line react-refresh/only-export-components
export const useSomaSkillInstallConfirmation = (): {
  confirmInstall: (request: SomaSkillInstallConfirmRequest) => Promise<boolean>
  updateInstallProgress: (progress?: SomaSkillInstallProgress) => void
  installConfirmation: React.JSX.Element
} => {
  const [request, setRequest] = useState<SomaSkillInstallConfirmRequest>()
  const resolverRef = useRef<((confirmed: boolean) => void) | undefined>(undefined)

  const settle = useCallback((confirmed: boolean) => {
    const resolve = resolverRef.current
    resolverRef.current = undefined
    setRequest((current) => {
      if (!current) return current
      if (confirmed && current.showProgress) {
        return { ...current, phase: 'installing', completed: 0 }
      }
      return undefined
    })
    resolve?.(confirmed)
  }, [])

  const updateInstallProgress = useCallback((progress?: SomaSkillInstallProgress) => {
    setRequest((current) => {
      if (!current) return current
      if (!progress) return undefined
      return {
        ...current,
        phase: 'installing',
        count: progress.total,
        completed: progress.completed,
        currentName: progress.currentName
      }
    })
  }, [])

  const confirmInstall = useCallback(
    (next: SomaSkillInstallConfirmRequest): Promise<boolean> =>
      new Promise<boolean>((resolve) => {
        resolverRef.current?.(false)
        resolverRef.current = resolve
        setRequest(next)
      }),
    []
  )

  useEffect(
    () => () => {
      resolverRef.current?.(false)
      resolverRef.current = undefined
    },
    []
  )

  return {
    confirmInstall,
    updateInstallProgress,
    installConfirmation: (
      <SomaSkillInstallConfirmDialog
        request={request}
        onCancel={() => settle(false)}
        onConfirm={() => settle(true)}
      />
    )
  }
}
