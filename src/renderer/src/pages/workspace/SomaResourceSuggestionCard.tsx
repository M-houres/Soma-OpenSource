import {
  Database,
  Download,
  ExternalLink,
  Info,
  PlugZap,
  Sparkles,
  UserRound,
  X
} from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { canonicalSomaSkillId } from '@/pages/soma/resource-catalog'
import { useSomaSkillInstallStore } from '@/stores/soma-skill-install-store'
import { useSettingsStore } from '@/stores/settings-store'

import {
  connectSuggestedConnector,
  installSuggestedSkill,
  isSuggestedConnectorConnected,
  isSuggestedSkillInstalled,
  openSuggestedDatabase,
  openSuggestedSpecialist,
  type SuggestedSkillInstallFailure
} from './soma-resource-suggestion-actions'
import {
  dismissSomaSuggestionBatch,
  isSomaSuggestionBatchDismissed,
  somaSuggestionAction,
  type SomaResourceSuggestion,
  type SomaSuggestionAction,
  type SomaSuggestionStatus,
  type SomaSuggestionType,
  type SomaSuggestedResource
} from './soma-resource-suggestion-presentation'

const TYPE_ICON: Record<SomaSuggestionType, typeof Sparkles> = {
  skill: Sparkles,
  connector: PlugZap,
  database: Database,
  expert: UserRound
}

const statusClass = (status: SomaSuggestionStatus): string => {
  if (status === 'paid' || status === 'needs_application')
    return 'bg-status-warning-surface text-status-warning-foreground dark:bg-status-warning-dark-surface dark:text-status-warning-dark-foreground'
  return 'bg-bg-200 text-text-200'
}

const SomaResourceSuggestionCard = ({
  suggestion
}: {
  suggestion: SomaResourceSuggestion
}): React.JSX.Element | null => {
  const { t } = useTranslation()
  const skills = useSettingsStore((state) => state.skills)
  const skillsLoaded = useSettingsStore((state) => state.skillsLoaded)
  const connectors = useSettingsStore((state) => state.connectors)
  const connectorsLoaded = useSettingsStore((state) => state.connectorsLoaded)
  const loadSkills = useSettingsStore((state) => state.loadSkills)
  const loadConnectors = useSettingsStore((state) => state.loadConnectors)
  const installOperations = useSomaSkillInstallStore((state) => state.operations)
  const [dismissed, setDismissed] = useState(() =>
    isSomaSuggestionBatchDismissed(suggestion.batchKey)
  )
  const [busyKey, setBusyKey] = useState<string>()
  const [error, setError] = useState<{ key: string; message: string }>()
  const [notice, setNotice] = useState<string>()
  const [completedKeys, setCompletedKeys] = useState<ReadonlySet<string>>(() => new Set())

  // The suggestion payload is a snapshot. Subscribe to the real catalogs so an install completed in
  // another surface (or before a remount/replay) is reflected here instead of offering it again.
  useEffect(() => {
    if (!skillsLoaded) void loadSkills().catch(() => undefined)
  }, [loadSkills, skillsLoaded])
  useEffect(() => {
    if (!connectorsLoaded) void loadConnectors().catch(() => undefined)
  }, [connectorsLoaded, loadConnectors])

  const completedInCatalog = useMemo(() => {
    const keys = new Set<string>()
    for (const item of suggestion.items) {
      const completed =
        item.type === 'skill'
          ? isSuggestedSkillInstalled(skills, item.id)
          : item.type === 'connector'
            ? isSuggestedConnectorConnected(connectors, item.id)
            : false
      if (completed) keys.add(`${item.type}:${item.id}`)
    }
    return keys
  }, [connectors, skills, suggestion.items])

  const visible = suggestion.items
    .filter((item) => item.status !== 'installed' && item.status !== 'connected')
    .filter(
      (item) =>
        completedKeys.has(`${item.type}:${item.id}`) ||
        !completedInCatalog.has(`${item.type}:${item.id}`)
    )
    .slice(0, 3)

  if (dismissed) return null
  if (visible.length === 0)
    return (
      <p
        data-testid="soma-resource-suggestion-card"
        role="status"
        className="rounded-lg border border-border-200 bg-bg-000 px-2.5 py-2 text-xs text-text-300"
      >
        {t('These resources are already installed or connected.')}
      </p>
    )

  const typeLabel = (type: SomaSuggestionType): string => {
    if (type === 'skill') return t('Skill')
    if (type === 'connector') return t('Connector')
    if (type === 'database') return t('Database resource')
    return t('Expert')
  }

  const statusLabel = (status: SomaSuggestionStatus): string => {
    if (status === 'not_installed') return t('Not installed')
    if (status === 'not_connected') return t('Not connected')
    if (status === 'needs_application') return t('Application required')
    if (status === 'paid') return t('Paid access')
    return t('Directory only')
  }

  const actionLabel = (action: SomaSuggestionAction): string => {
    if (action === 'install') return t('Install')
    if (action === 'connect') return t('Connect')
    if (action === 'open') return t('Open')
    if (action === 'specialist') return t('View Specialist')
    return t('View access details')
  }

  const installFailureMessage = (reason: SuggestedSkillInstallFailure): string => {
    if (reason === 'catalog-unavailable')
      return t('The resource service is unavailable. Try again.')
    if (reason === 'not-listed')
      return t('This Skill is not currently available in the cloud catalog.')
    if (reason === 'network')
      return t('The resource service is unreachable. Check your connection and try again.')
    if (reason === 'revoked') return t('This Skill was withdrawn by Soma and cannot be installed.')
    if (reason === 'integrity') return t('This Skill failed its integrity check. Try again later.')
    if (reason === 'storage')
      return t('Soma could not write this Skill to disk. Check free space and permissions.')
    if (reason === 'conflict')
      return t('Another installed Skill uses the same name. Rename or remove it first.')
    if (reason === 'settings-unavailable') return t('Settings are unavailable. Try again.')
    return t('Could not install this Skill. Try again.')
  }

  const runAction = async (item: SomaSuggestedResource): Promise<void> => {
    const action = somaSuggestionAction(item)
    if (!action) return
    const key = `${item.type}:${item.id}`
    if (action === 'open' || action === 'details') {
      if (!openSuggestedDatabase(item.id, action === 'details'))
        setError({ key, message: t('Could not open this resource. Try again.') })
      return
    }
    if (action === 'specialist') {
      openSuggestedSpecialist()
      return
    }

    setBusyKey(key)
    setError(undefined)
    setNotice(undefined)
    try {
      if (action === 'install') {
        const result = await installSuggestedSkill(item.id)
        if (result.ok) {
          setCompletedKeys((previous) => new Set(previous).add(key))
        } else if (result.reason === 'pending') {
          setNotice(
            t('Installation is still running. It will appear in your library when finished.')
          )
        } else {
          setError({ key, message: installFailureMessage(result.reason) })
        }
      } else if (action === 'connect') {
        const result = await connectSuggestedConnector(item.id)
        if (result.ok) {
          setCompletedKeys((previous) => new Set(previous).add(key))
          if (result.needsCredentials)
            setNotice(
              t(
                'Connected. Add your NCBI contact email in Settings → Credentials before first use.'
              )
            )
        } else {
          setError({
            key,
            message:
              result.reason === 'settings-unavailable'
                ? t('Settings are unavailable. Try again.')
                : result.reason === 'not-found'
                  ? t('This Connector is not available in this version of Soma.')
                  : t('Could not connect this Connector. Try again.')
          })
        }
      }
    } finally {
      setBusyKey(undefined)
    }
  }

  return (
    <section
      data-testid="soma-resource-suggestion-card"
      aria-label={t('Suggested resources')}
      className="min-w-0 overflow-hidden rounded-lg border border-border-200 bg-bg-000"
    >
      <div className="flex items-center gap-2 border-b border-border-200/70 px-2.5 py-2">
        <span className="flex size-7 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary">
          <Sparkles className="size-4" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <h4 className="text-[13px] font-medium text-text-000">{t('Suggested resources')}</h4>
          {suggestion.contextLabel ? (
            <p className="truncate text-xs text-text-200">{suggestion.contextLabel}</p>
          ) : null}
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          aria-label={t('Close suggested resources')}
          onClick={() => {
            dismissSomaSuggestionBatch(suggestion.batchKey)
            setDismissed(true)
          }}
        >
          <X aria-hidden="true" />
        </Button>
      </div>
      <ul className="divide-y divide-border-200/70">
        {visible.map((item) => {
          const Icon = TYPE_ICON[item.type]
          const key = `${item.type}:${item.id}`
          const operation =
            item.type === 'skill' ? installOperations[canonicalSomaSkillId(item.id)] : undefined
          const completed =
            completedKeys.has(key) ||
            operation?.phase === 'installed' ||
            operation?.phase === 'refresh_pending'
          const action = completed ? undefined : somaSuggestionAction(item)
          return (
            <li
              key={key}
              data-soma-resource-id={item.id}
              className="flex min-w-0 items-center gap-2 px-2.5 py-2"
            >
              <span className="flex size-6 shrink-0 items-center justify-center rounded bg-bg-200 text-text-200">
                <Icon className="size-3.5" aria-hidden="true" />
              </span>
              <span className="shrink-0 rounded bg-bg-200 px-1.5 py-0.5 text-xs text-text-200">
                {typeLabel(item.type)}
              </span>
              <div className="min-w-0 flex-1">
                <div className="truncate text-xs font-medium text-text-000">{item.name}</div>
                <div className="truncate text-xs text-text-300">{item.description}</div>
              </div>
              <span
                className={`shrink-0 rounded px-1.5 py-0.5 text-xs ${statusClass(item.status)}`}
              >
                {completed
                  ? item.type === 'connector'
                    ? t('Connected')
                    : t('Installed')
                  : statusLabel(item.status)}
              </span>
              {action ? (
                <Button
                  type="button"
                  variant={action === 'details' ? 'ghost' : 'outline'}
                  size="xs"
                  disabled={busyKey === key}
                  aria-label={
                    busyKey === key
                      ? action === 'install'
                        ? t('Installing {{name}}', { name: item.name })
                        : t('Connecting {{name}}', { name: item.name })
                      : t('{{action}} {{name}}', {
                          action: actionLabel(action),
                          name: item.name
                        })
                  }
                  onClick={() => void runAction(item)}
                >
                  {busyKey === key
                    ? action === 'install'
                      ? t('Installing…')
                      : t('Connecting…')
                    : actionLabel(action)}
                  {action === 'open' || action === 'details' ? (
                    <ExternalLink data-icon="inline-end" aria-hidden="true" />
                  ) : action === 'install' ? (
                    <Download data-icon="inline-end" aria-hidden="true" />
                  ) : action === 'connect' ? (
                    <PlugZap data-icon="inline-end" aria-hidden="true" />
                  ) : action === 'specialist' ? (
                    <UserRound data-icon="inline-end" aria-hidden="true" />
                  ) : (
                    <Info data-icon="inline-end" aria-hidden="true" />
                  )}
                </Button>
              ) : null}
            </li>
          )
        })}
      </ul>
      {notice ? (
        <p
          role="status"
          className="border-t border-border-200/70 px-2.5 py-2 text-xs text-text-300"
        >
          {notice}
        </p>
      ) : null}
      {error && !completedInCatalog.has(error.key) ? (
        <p
          role="alert"
          className="border-t border-border-200/70 px-2.5 py-2 text-xs text-status-failure-foreground"
        >
          {error.message}
        </p>
      ) : null}
    </section>
  )
}

export { SomaResourceSuggestionCard }
