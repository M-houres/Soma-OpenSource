import { Download, Trash2, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import type { SkillView } from '../../../../shared/settings'
import type { SkillCleanupCandidate } from './skills-cleanup'
import { presentSkillName } from '@/pages/soma/resource-catalog'
import { ErrorNotice } from '@/components/error-notice'
import { Button } from '@/components/ui/button'
import * as Dialog from '@/components/ui/dialog'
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
import { cn } from '@/lib/utils'

type CleanupStep = 'select' | 'confirm'

const errorMessage = (error: unknown): string => {
  const message = error instanceof Error ? error.message : String(error)
  return message.replace(/^Error invoking remote method '[^']*':\s*/, '').replace(/^Error:\s*/, '')
}

export function SkillsCleanupDialog({
  onOpenChange,
  candidates,
  canExport,
  onExport,
  onDelete
}: {
  onOpenChange: (open: boolean) => void
  candidates: readonly SkillCleanupCandidate[]
  canExport: boolean
  onExport: (skill: SkillView) => Promise<void>
  onDelete: (skill: SkillView) => Promise<void>
}): React.JSX.Element {
  const { t } = useTranslation()
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(() => new Set())
  const [step, setStep] = useState<CleanupStep>('select')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | undefined>()
  const [notice, setNotice] = useState<string | undefined>()

  const selected = useMemo(
    () => candidates.filter((candidate) => selectedKeys.has(candidate.key)),
    [candidates, selectedKeys]
  )
  const removable = useMemo(
    () => selected.filter((candidate) => !candidate.blockedReason),
    [selected]
  )

  const toggle = (key: string): void => {
    if (busy) return
    setNotice(undefined)
    setError(undefined)
    setSelectedKeys((current) => {
      const next = new Set(current)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }

  const exportSelected = async (): Promise<void> => {
    if (!canExport || busy || selected.length === 0) return
    setBusy(true)
    setError(undefined)
    setNotice(undefined)
    let exported = 0
    let firstFailure = ''
    for (const candidate of selected) {
      try {
        await onExport(candidate.skill)
        exported += 1
      } catch (cause) {
        if (!firstFailure) firstFailure = errorMessage(cause)
      }
    }
    setBusy(false)
    if (exported === selected.length) {
      setNotice(
        t('Exported {{total}} Skill backups.', {
          total: exported
        })
      )
      return
    }
    setError(
      firstFailure ||
        t('Exported {{exported}} of {{total}} Skill backups.', {
          exported,
          total: selected.length
        })
    )
  }

  const deleteSelected = async (): Promise<void> => {
    if (busy || step !== 'confirm' || removable.length === 0) return
    setBusy(true)
    setError(undefined)
    setNotice(undefined)
    let deleted = 0
    let firstFailure = ''
    const failedKeys: string[] = []
    for (const candidate of removable) {
      try {
        await onDelete(candidate.skill)
        deleted += 1
      } catch (cause) {
        failedKeys.push(candidate.key)
        if (!firstFailure) firstFailure = errorMessage(cause)
      }
    }
    setBusy(false)
    if (failedKeys.length === 0) {
      onOpenChange(false)
      return
    }
    setSelectedKeys(new Set(failedKeys))
    setStep('select')
    setError(
      firstFailure ||
        t('Deleted {{deleted}} of {{total}} unavailable Skills.', {
          deleted,
          total: removable.length
        })
    )
  }

  const unavailableLabel = (skill: SkillView): string =>
    skill.availability === 'incompatible-version'
      ? skill.versionRange
        ? t('Requires Soma {{version}}', { version: skill.versionRange })
        : t('Incompatible version')
      : t('Identity conflict')

  return (
    <Dialog.Root
      open
      onOpenChange={(nextOpen) => {
        if (!busy) onOpenChange(nextOpen)
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className={cn(dialogOverlayClassName, 'z-[60]')} />
        <Dialog.Content
          aria-busy={busy}
          className={dialogPanelClassName(
            'z-[60] flex max-h-[calc(100svh-2rem)] w-[min(620px,calc(100vw-2rem))] flex-col overscroll-contain p-0'
          )}
        >
          <div className={cn(dialogHeaderClassName, 'shrink-0 items-start justify-start')}>
            <Trash2
              className="mt-0.5 size-5 shrink-0 text-status-warning-foreground dark:text-status-warning-dark-foreground"
              aria-hidden="true"
            />
            <div className="min-w-0 flex-1">
              <Dialog.Title className={dialogTitleClassName}>
                {t('Clean up unavailable Skills')}
              </Dialog.Title>
              <Dialog.Description
                className={cn(dialogDescriptionClassName, 'text-xs [text-wrap:pretty]')}
              >
                {t(
                  'Review unavailable personal or imported Skill packages. Nothing is removed until you confirm, and backups are created only when you choose Export selected.'
                )}
              </Dialog.Description>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label={t('Close')}
              className={cn(dialogCloseButtonClassName, 'shrink-0')}
              disabled={busy}
              onClick={() => onOpenChange(false)}
            >
              <X className="size-4" aria-hidden="true" />
            </Button>
          </div>

          <div className={cn(dialogBodyClassName, 'min-h-0 flex-1 overflow-y-auto')}>
            {step === 'select' ? (
              <>
                <p className="mb-3 text-xs leading-5 text-muted-foreground">
                  {t(
                    'Select one or more user-installed packages. Packages owned or used by Specialists stay protected.'
                  )}
                </p>
                <ul className="space-y-1.5">
                  {candidates.map(({ key, skill, blockedReason }) => (
                    <li key={key} className="rounded-lg border border-border px-3 py-2.5 text-sm">
                      <label
                        className={cn(
                          'flex items-start gap-3',
                          blockedReason && !canExport ? 'cursor-default' : 'cursor-pointer'
                        )}
                      >
                        <input
                          type="checkbox"
                          className="mt-0.5 size-4 shrink-0 accent-primary"
                          aria-label={t('Select {{name}}', {
                            name: presentSkillName(skill)
                          })}
                          checked={selectedKeys.has(key)}
                          disabled={busy || (Boolean(blockedReason) && !canExport)}
                          onChange={() => toggle(key)}
                        />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-medium text-foreground">
                            {presentSkillName(skill)}
                          </span>
                          <span className="mt-0.5 block text-xs text-muted-foreground">
                            {skill.source === 'personal' ? t('Personal') : t('Imported')} ·{' '}
                            {unavailableLabel(skill)}
                          </span>
                          {blockedReason ? (
                            <span className="mt-1 block text-xs text-status-warning-foreground dark:text-status-warning-dark-foreground">
                              {blockedReason}
                            </span>
                          ) : null}
                        </span>
                      </label>
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <>
                <p className="mb-3 text-sm leading-6 text-foreground">
                  {t(
                    'Delete selected Skill packages ({{total}})? This permanently removes only the user-installed copies. Export them first if you may need the files later.',
                    { total: removable.length }
                  )}
                </p>
                <ul className="space-y-1 rounded-lg border border-border bg-muted/35 px-3 py-2 text-xs leading-5">
                  {removable.map(({ key, skill }) => (
                    <li key={key}>{presentSkillName(skill)}</li>
                  ))}
                </ul>
              </>
            )}

            {notice ? (
              <p role="status" className="mt-3 text-xs text-muted-foreground">
                {notice}
              </p>
            ) : null}
            {error ? (
              <ErrorNotice inline role="alert" tone="amber" className="mt-3" description={error} />
            ) : null}
          </div>

          <div className={cn(dialogFooterClassName, 'shrink-0')}>
            {step === 'select' ? (
              <>
                <Button
                  type="button"
                  variant="outline"
                  disabled={busy}
                  onClick={() => onOpenChange(false)}
                >
                  {t('Cancel', { ns: 'common' })}
                </Button>
                {canExport ? (
                  <Button
                    type="button"
                    variant="outline"
                    disabled={busy || selected.length === 0}
                    onClick={() => void exportSelected()}
                  >
                    <Download className="size-3.5" aria-hidden="true" />
                    {t('Export selected')}
                  </Button>
                ) : null}
                <Button
                  type="button"
                  variant="destructive"
                  disabled={busy || removable.length === 0}
                  onClick={() => {
                    setError(undefined)
                    setNotice(undefined)
                    setStep('confirm')
                  }}
                >
                  {t('Review deletion')}
                </Button>
              </>
            ) : (
              <>
                <Button
                  type="button"
                  variant="outline"
                  disabled={busy}
                  onClick={() => setStep('select')}
                >
                  {t('Back')}
                </Button>
                <Button
                  type="button"
                  variant="destructive"
                  disabled={busy || removable.length === 0}
                  onClick={() => void deleteSelected()}
                >
                  {t('Confirm deletion')} <span className="tabular-nums">{removable.length}</span>
                </Button>
              </>
            )}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
