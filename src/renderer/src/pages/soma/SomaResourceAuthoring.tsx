import { ArrowRight } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { useSettingsStore } from '@/stores/settings-store'
import type {
  ConnectorTemplateDefinition,
  CustomServerView,
  SkillView
} from '../../../../shared/settings'
import { ConnectorAddForm } from '../settings/ConnectorAddForm'
import { ConnectorExportView } from '../settings/ConnectorExportView'
import { ConnectorImportView } from '../settings/ConnectorImportView'
import { SkillEditor, SkillEditLoader } from '../settings/SkillEditor'
import { SkillImportView } from '../settings/SkillImportView'
import { SkillUploadView } from '../settings/SkillUploadView'

export type SomaResourceAuthoringRequest =
  | { kind: 'skill-create' }
  | { kind: 'skill-edit'; skillId: string }
  | { kind: 'skill-import' }
  | {
      kind: 'skill-delete'
      skill: SkillView & { source: 'imported' | 'personal' }
      displayName: string
    }
  | { kind: 'connector-add'; template?: ConnectorTemplateDefinition }
  | { kind: 'connector-edit'; server: CustomServerView }
  | { kind: 'connector-import' }
  | { kind: 'connector-export'; server: CustomServerView }
  | { kind: 'connector-delete'; server: CustomServerView }

type SomaResourceAuthoringProps = {
  request: SomaResourceAuthoringRequest
  onDone: () => void
  onCancel: () => void
  onReplace: (request: SomaResourceAuthoringRequest) => void
}

const CreateSkillView = ({ onDone }: { onDone: () => void }): React.JSX.Element => {
  const createSkill = useSettingsStore((state) => state.createSkill)

  return (
    <div className="flex min-h-[620px] flex-col">
      <SkillEditor
        initial={{ name: '', description: '', body: '' }}
        onCancel={onDone}
        onSave={async (draft) => {
          await createSkill({
            name: draft.name,
            description: draft.description,
            body: draft.body,
            metadata: draft.metadata,
            references: draft.references
          })
          onDone()
        }}
      />
    </div>
  )
}

const SkillImportAuthoringView = ({
  onDone,
  onCreateInstead
}: {
  onDone: () => void
  onCreateInstead: () => void
}): React.JSX.Element => {
  const { t } = useTranslation()
  const [mode, setMode] = useState<'upload' | 'github'>('upload')

  return (
    <div>
      <div
        role="tablist"
        aria-label={t('Import')}
        className="flex flex-wrap gap-1 border-b border-border-300/60 px-5 pt-4"
      >
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'upload'}
          data-testid="resource-skill-import-upload"
          onClick={() => setMode('upload')}
          className={
            mode === 'upload'
              ? 'rounded-t-md border-b-2 border-primary px-3 py-2 text-xs font-medium text-text-000'
              : 'rounded-t-md border-b-2 border-transparent px-3 py-2 text-xs font-medium text-text-300 hover:text-text-000'
          }
        >
          {t('Upload')}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'github'}
          data-testid="resource-skill-import-github"
          onClick={() => setMode('github')}
          className={
            mode === 'github'
              ? 'rounded-t-md border-b-2 border-primary px-3 py-2 text-xs font-medium text-text-000'
              : 'rounded-t-md border-b-2 border-transparent px-3 py-2 text-xs font-medium text-text-300 hover:text-text-000'
          }
        >
          {t('Import from GitHub')}
        </button>
      </div>
      {mode === 'upload' ? (
        <SkillUploadView onUploaded={onDone} onWriteInstead={onCreateInstead} />
      ) : (
        <SkillImportView onImported={onDone} />
      )}
    </div>
  )
}

const DeleteSkillView = ({
  skill,
  displayName,
  onDone,
  onCancel
}: {
  skill: SkillView & { source: 'imported' | 'personal' }
  displayName: string
  onDone: () => void
  onCancel: () => void
}): React.JSX.Element => {
  const { t } = useTranslation()
  const deleteSkill = useSettingsStore((state) => state.deleteSkill)
  const [deleting, setDeleting] = useState(false)
  const [error, setError] = useState<string>()

  const remove = async (): Promise<void> => {
    if (deleting) return
    setDeleting(true)
    setError(undefined)
    try {
      await deleteSkill(skill.id, skill.source, skill.directoryName)
      onDone()
    } catch (cause) {
      setError(
        cause instanceof Error && cause.message
          ? cause.message
          : t('This Skill is protected and cannot be deleted.')
      )
    } finally {
      setDeleting(false)
    }
  }

  return (
    <div className="space-y-5 p-5">
      <p className="text-base font-medium text-text-000">
        {skill.source === 'personal'
          ? t('Delete “{{name}}”?', { name: displayName })
          : t('Uninstall “{{name}}”?', { name: displayName })}
      </p>
      {error ? (
        <p role="alert" className="text-sm leading-6 text-danger-000">
          {error}
        </p>
      ) : null}
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="ghost" onClick={onCancel} disabled={deleting}>
          {t('Cancel')}
        </Button>
        <Button
          type="button"
          variant="destructive"
          data-testid="resource-confirm-delete"
          disabled={deleting}
          onClick={() => void remove()}
        >
          {deleting
            ? skill.source === 'personal'
              ? t('Deleting…')
              : t('Uninstalling…')
            : skill.source === 'personal'
              ? t('Delete')
              : t('Uninstall')}
        </Button>
      </div>
    </div>
  )
}

const DeleteConnectorView = ({
  server,
  onDone,
  onCancel
}: {
  server: CustomServerView
  onDone: () => void
  onCancel: () => void
}): React.JSX.Element => {
  const { t } = useTranslation()
  const removeCustomServer = useSettingsStore((state) => state.removeCustomServer)
  const [deleting, setDeleting] = useState(false)
  const [error, setError] = useState<string>()

  const remove = async (): Promise<void> => {
    if (deleting) return
    setDeleting(true)
    setError(undefined)
    try {
      await removeCustomServer(server.id)
      onDone()
    } catch {
      setError(t('Could not remove this Connector.'))
    } finally {
      setDeleting(false)
    }
  }

  return (
    <div className="space-y-5 p-5">
      <p className="text-base font-medium text-text-000">
        {t('Delete “{{name}}”?', { name: server.displayName })}
      </p>
      <p className="max-w-[62ch] text-sm leading-6 text-text-200">
        {t(
          'This removes the Connector configuration and credentials from this app. Existing conversation history is kept.'
        )}
      </p>
      {error ? (
        <p role="alert" className="text-sm leading-6 text-danger-000">
          {error}
        </p>
      ) : null}
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="ghost" onClick={onCancel} disabled={deleting}>
          {t('Cancel')}
        </Button>
        <Button
          type="button"
          variant="destructive"
          data-testid="resource-confirm-delete"
          disabled={deleting}
          onClick={() => void remove()}
        >
          {deleting ? t('Deleting…') : t('Delete')}
        </Button>
      </div>
    </div>
  )
}

export const SomaResourceAuthoring = ({
  request,
  onDone,
  onCancel,
  onReplace
}: SomaResourceAuthoringProps): React.JSX.Element => {
  const { t } = useTranslation()
  const isSkill = request.kind.startsWith('skill-')

  const heading =
    request.kind === 'skill-create'
      ? t('Create skill')
      : request.kind === 'skill-edit'
        ? t('Edit skill')
        : request.kind === 'skill-import'
          ? t('Import')
          : request.kind === 'connector-add'
            ? t('Add connector')
            : request.kind === 'connector-edit'
              ? t('Edit')
              : request.kind === 'connector-import'
                ? t('Import configuration')
                : request.kind === 'connector-export'
                  ? t('Export Connector configuration')
                  : t('Delete')

  return (
    <div
      data-testid="resource-authoring-page"
      className="mx-auto w-full max-w-[1040px] px-5 pb-20 pt-3 sm:px-7 lg:px-9"
    >
      <Button
        type="button"
        variant="ghost"
        size="sm"
        data-testid="resource-authoring-back"
        onClick={onCancel}
        className="-ml-2 h-8 gap-1.5 px-2 text-xs text-text-300 hover:text-text-000"
      >
        <ArrowRight className="size-3.5 rotate-180" aria-hidden="true" />
        {isSkill ? t('Back to skills') : t('Back to data')}
      </Button>

      <header className="mt-7 max-w-[960px] border-b border-border-300/60 pb-5">
        <p className="text-xs text-text-300">
          {isSkill ? t('Research skill') : t('Research connector')}
        </p>
        <h1 className="mt-1 text-[24px] font-semibold leading-8 tracking-[-0.03em] text-text-000">
          {heading}
        </h1>
      </header>

      <section className="mt-1 overflow-hidden bg-bg-000">
        {request.kind === 'skill-create' ? <CreateSkillView onDone={onDone} /> : null}
        {request.kind === 'skill-edit' ? (
          <div className="flex min-h-[620px] flex-col">
            <SkillEditLoader skillId={request.skillId} onDone={onDone} onSaved={onDone} />
          </div>
        ) : null}
        {request.kind === 'skill-import' ? (
          <SkillImportAuthoringView
            onDone={onDone}
            onCreateInstead={() => onReplace({ kind: 'skill-create' })}
          />
        ) : null}
        {request.kind === 'skill-delete' ? (
          <DeleteSkillView
            skill={request.skill}
            displayName={request.displayName}
            onDone={onDone}
            onCancel={onCancel}
          />
        ) : null}
        {request.kind === 'connector-add' ? (
          <ConnectorAddForm
            initialTemplate={request.template}
            onDone={onDone}
            onCancel={onCancel}
          />
        ) : null}
        {request.kind === 'connector-edit' ? (
          <ConnectorAddForm editServer={request.server} onDone={onDone} onCancel={onCancel} />
        ) : null}
        {request.kind === 'connector-import' ? (
          <ConnectorImportView
            onUse={(template) => onReplace({ kind: 'connector-add', template })}
            onCancel={onCancel}
          />
        ) : null}
        {request.kind === 'connector-export' ? (
          <ConnectorExportView id={request.server.id} onDone={onDone} />
        ) : null}
        {request.kind === 'connector-delete' ? (
          <DeleteConnectorView server={request.server} onDone={onDone} onCancel={onCancel} />
        ) : null}
      </section>
    </div>
  )
}
