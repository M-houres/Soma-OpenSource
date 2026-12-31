import { RotateCcw, ShieldCheck } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import * as AlertDialog from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { DiagnosticDetails } from '@/components/diagnostic-details'
import {
  dialogBodyClassName,
  dialogDescriptionClassName,
  dialogFooterClassName,
  dialogHeaderClassName,
  dialogOverlayClassName,
  dialogPanelClassName,
  dialogTitleClassName
} from '@/components/ui/dialog-chrome'
import type {
  ProjectResourceLockChange,
  RefreshProjectResourceLockResult
} from '../../../../shared/projects'
import { errorDetail } from '@/lib/error-detail'
import { userFacingErrorMessage } from '@/lib/user-facing-error'
import {
  presentSomaConnectorIdName,
  presentSomaSkillIdName
} from '../soma/resource-catalog'

type ProjectResourceLockDialogProps = {
  open: boolean
  projectId: string | undefined
  preview: RefreshProjectResourceLockResult | undefined
  onClose: () => void
  onCompleted: () => void
}

const CHANGE_ORDER: readonly ProjectResourceLockChange['change'][] = [
  'removed',
  'version',
  'content',
  'added'
]

const CHANGE_LABELS: Record<ProjectResourceLockChange['change'], string> = {
  added: 'Added',
  removed: 'Removed',
  version: 'Version changed',
  content: 'Content changed'
}

const RESOURCE_KIND_LABELS: Record<ProjectResourceLockChange['kind'], string> = {
  skill: 'Skill',
  connector: 'Connector',
  specialist: 'Specialist',
  native: 'Built-in capability',
  notebook: 'Notebook tool'
}

const presentResourceName = (item: ProjectResourceLockChange): string | undefined => {
  if (item.kind === 'skill') {
    const name = presentSomaSkillIdName(item.id)
    return name === item.id ? undefined : name
  }
  if (item.kind === 'connector') {
    const name = presentSomaConnectorIdName(item.id)
    return name === item.id ? undefined : name
  }
  return undefined
}

const resourceChangeDetail = (changes: readonly ProjectResourceLockChange[]): string =>
  changes
    .map((item) => {
      const versions = [
        item.lockedVersion ? `locked=${item.lockedVersion}` : undefined,
        item.availableVersion ? `available=${item.availableVersion}` : undefined
      ].filter(Boolean)
      return [item.change, item.kind, item.id, ...versions].join('\t')
    })
    .join('\n')

const ProjectResourceLockDialog = ({
  open,
  projectId,
  preview,
  onClose,
  onCompleted
}: ProjectResourceLockDialogProps): React.JSX.Element => {
  const { t } = useTranslation()
  const [phase, setPhase] = useState<'preview' | 'applying' | 'updated' | 'restoring' | 'restored'>(
    'preview'
  )
  const [applied, setApplied] = useState<RefreshProjectResourceLockResult>()
  const [error, setError] = useState<string>()
  const [errorDetailText, setErrorDetailText] = useState<string>()

  /* eslint-disable react-hooks/set-state-in-effect -- Opening a new preview intentionally resets
     this modal's local apply/error state; the effect syncs React state to prop identity. */
  useEffect(() => {
    if (!open) return
    setPhase('preview')
    setApplied(undefined)
    setError(undefined)
    setErrorDetailText(undefined)
  }, [open, preview])
  /* eslint-enable react-hooks/set-state-in-effect */

  const grouped = useMemo(() => {
    const changes = preview?.changes ?? []
    return CHANGE_ORDER.map((change) => ({
      change,
      items: changes.filter((item) => item.change === change)
    })).filter((group) => group.items.length > 0)
  }, [preview])

  const busy = phase === 'applying' || phase === 'restoring'
  const canRestore = phase === 'updated' && Boolean(applied?.backupName)

  const apply = async (): Promise<void> => {
    if (!projectId || busy) return
    setPhase('applying')
    setError(undefined)
    setErrorDetailText(undefined)
    try {
      const result = await window.api.projects.refreshResourceLock({
        id: projectId,
        mode: 'apply'
      })
      setApplied(result)
      setPhase('updated')
      onCompleted()
    } catch (cause) {
      setError(userFacingErrorMessage(cause))
      setErrorDetailText(errorDetail(cause))
      setPhase('preview')
    }
  }

  const restore = async (): Promise<void> => {
    if (!projectId || !applied?.backupName || busy) return
    setPhase('restoring')
    setError(undefined)
    setErrorDetailText(undefined)
    try {
      await window.api.projects.refreshResourceLock({
        id: projectId,
        mode: 'rollback',
        backupName: applied.backupName
      })
      setPhase('restored')
      onCompleted()
    } catch (cause) {
      setError(userFacingErrorMessage(cause))
      setErrorDetailText(errorDetail(cause))
      setPhase('updated')
    }
  }

  return (
    <AlertDialog.Root open={open} onOpenChange={(next) => !busy && !next && onClose()}>
      <AlertDialog.Portal>
        <AlertDialog.Overlay className={dialogOverlayClassName} />
        <AlertDialog.Content
          className={dialogPanelClassName('w-[min(560px,calc(100vw-2rem))] p-0')}
        >
          <div className={dialogHeaderClassName}>
            <AlertDialog.Title className={dialogTitleClassName}>
              {preview?.status === 'lock-missing'
                ? t('Create project resource lock')
                : phase === 'updated'
                  ? t('Project resources updated')
                  : phase === 'restored'
                    ? t('Previous project resources restored')
                    : t('Review project resource update')}
            </AlertDialog.Title>
          </div>

          <div className={dialogBodyClassName}>
            {phase === 'updated' ? (
              <>
                <AlertDialog.Description className={dialogDescriptionClassName}>
                  {t(
                    'The previous resource lock was saved with this project. Restore it if the update does not reproduce your earlier result.'
                  )}
                </AlertDialog.Description>
                <p className="mt-3 text-xs text-muted-foreground">
                  {t('{{locked}} → {{available}} resources', {
                    locked: applied?.previousResourceCount ?? 0,
                    available: applied?.resourceCount ?? 0
                  })}
                </p>
              </>
            ) : phase === 'restored' ? (
              <AlertDialog.Description className={dialogDescriptionClassName}>
                {t('The project is pinned to its earlier resource snapshot again.')}
              </AlertDialog.Description>
            ) : (
              <>
                <AlertDialog.Description className={dialogDescriptionClassName}>
                  {preview?.status === 'lock-missing'
                    ? t(
                        'This project has no resource lock yet. Soma can create one from the resources currently available on this computer.'
                      )
                    : t(
                        'Soma compared the resources pinned by this project with the resources available now. Nothing has changed yet.'
                      )}
                </AlertDialog.Description>
                <p className="mt-3 text-xs text-muted-foreground">
                  {t('{{locked}} → {{available}} resources', {
                    locked: preview?.previousResourceCount ?? 0,
                    available: preview?.resourceCount ?? 0
                  })}
                </p>
                {grouped.length === 0 ? (
                  <p className="mt-4 text-sm text-muted-foreground">
                    {t('No resource changes were found.')}
                  </p>
                ) : (
                  <div className="mt-4 space-y-3">
                    {grouped.map((group) => (
                      <section key={group.change}>
                        <h3 className="text-xs font-medium text-foreground">
                          {t(CHANGE_LABELS[group.change])}
                          <span className="ml-1.5 text-muted-foreground">{group.items.length}</span>
                        </h3>
                        <ul className="mt-1.5 space-y-1 text-xs text-muted-foreground">
                          {group.items.slice(0, 8).map((item) => (
                            <li key={`${item.kind}:${item.id}`} className="break-words">
                              <span className="font-medium text-foreground/80">
                                {presentResourceName(item) ?? t(RESOURCE_KIND_LABELS[item.kind])}
                              </span>
                            </li>
                          ))}
                        </ul>
                        {group.items.length > 8 ? (
                          <p className="mt-1 text-xs text-muted-foreground">
                            {t('and {{count}} more', { count: group.items.length - 8 })}
                          </p>
                        ) : null}
                      </section>
                    ))}
                  </div>
                )}
                <p className="mt-4 text-xs text-muted-foreground">
                  {t(
                    'Updating creates a new resource snapshot. The previous lock stays available for rollback.'
                  )}
                </p>
                {preview?.changes?.length ? (
                  <DiagnosticDetails detail={resourceChangeDetail(preview.changes)} copyable />
                ) : null}
              </>
            )}
            {error ? (
              <>
                <p className="mt-3 text-xs text-destructive" role="alert">
                  {error}
                </p>
                <DiagnosticDetails detail={errorDetailText} copyable />
              </>
            ) : null}
          </div>

          <div className={dialogFooterClassName}>
            {phase === 'preview' || phase === 'applying' ? (
              <>
                <AlertDialog.Cancel asChild>
                  <Button type="button" variant="ghost" disabled={busy}>
                    {t('Cancel')}
                  </Button>
                </AlertDialog.Cancel>
                <Button
                  type="button"
                  data-testid="project-resource-lock-confirm"
                  disabled={busy}
                  onClick={() => void apply()}
                >
                  <ShieldCheck aria-hidden="true" />
                  {busy
                    ? t('Updating project resources…')
                    : preview?.status === 'lock-missing'
                      ? t('Create project resource lock')
                      : t('Update project resources')}
                </Button>
              </>
            ) : null}
            {canRestore ? (
              <>
                <Button type="button" variant="ghost" onClick={onClose}>
                  {t('Close')}
                </Button>
                <Button type="button" variant="outline" onClick={() => void restore()}>
                  <RotateCcw aria-hidden="true" />
                  {t('Restore previous resources')}
                </Button>
              </>
            ) : null}
            {phase === 'restored' ? (
              <Button type="button" onClick={onClose}>
                {t('Close')}
              </Button>
            ) : null}
            {phase === 'restoring' ? (
              <Button type="button" disabled>
                {t('Restoring…')}
              </Button>
            ) : null}
          </div>
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  )
}

export { ProjectResourceLockDialog }
