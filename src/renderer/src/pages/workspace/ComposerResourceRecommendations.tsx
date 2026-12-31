import { BookMarked, Database, LoaderCircle, Plus } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import type { ConnectorView, SkillView } from '../../../../shared/settings'
import {
  canonicalSomaSkillId,
  collapseSomaInstalledSkillDuplicates,
  findSomaMarketplaceSkill,
  matchSomaConnectors,
  matchSomaSkills,
  presentConnectorName,
  presentSkillName,
  SOMA_BUNDLED_SKILLS
} from '@/pages/soma/resource-catalog'
import { mergeSomaMarketplaceSkills } from '@/pages/soma/soma-marketplace-catalog'
import { SOMA_PREINSTALLED_SKILL_ID_SET } from '@/pages/soma/soma-skill-group-catalog'
import { useSomaSkillInstallConfirmation } from '@/pages/soma/SomaSkillInstallConfirmDialog'
import { installSomaSkill, presentSomaSkillInstallFailure } from '@/stores/soma-skill-install-store'
import { useSomaMarketplaceStore } from '@/stores/soma-marketplace-store'

import { FOCUS_COMPOSER_EVENT } from './composer-focus-events'

type AutoPreparationState = Readonly<{
  phase: 'preparing' | 'added'
  name: string
}>

type ComposerResourceRecommendationsProps = {
  question: string
  skills: readonly SkillView[]
  connectors: readonly ConnectorView[]
  selectedSkillIds: readonly string[]
  disabled?: boolean
  onAddSkill: (skill: SkillView) => void
  onOpenConnector: (connector: ConnectorView) => void
}

export const ComposerResourceRecommendations = ({
  question,
  skills,
  connectors,
  selectedSkillIds,
  disabled = false,
  onAddSkill,
  onOpenConnector
}: ComposerResourceRecommendationsProps): React.JSX.Element | null => {
  const { t } = useTranslation()
  const marketplaceEntries = useSomaMarketplaceStore((state) => state.entries)
  const loadMarketplace = useSomaMarketplaceStore((state) => state.loadMarketplace)
  useEffect(() => {
    void loadMarketplace().catch(() => undefined)
  }, [loadMarketplace])
  const marketplaceSkills = useMemo(
    () => mergeSomaMarketplaceSkills(marketplaceEntries),
    [marketplaceEntries]
  )
  const installedSkills = useMemo(() => collapseSomaInstalledSkillDuplicates(skills), [skills])
  const [preparingMarketplaceId, setPreparingMarketplaceId] = useState<string>()
  const [preparationError, setPreparationError] = useState<string>()
  const [failedPreparation, setFailedPreparation] = useState<{
    marketplaceId: string
    skillName?: string
  }>()
  const [autoPreparation, setAutoPreparation] = useState<AutoPreparationState>()
  const projectedSkills = useMemo(
    () =>
      installedSkills.map((skill) => {
        const marketplaceSkill = findSomaMarketplaceSkill(skill, marketplaceSkills)
        return marketplaceSkill
          ? {
              ...skill,
              displayName: marketplaceSkill.name,
              description: marketplaceSkill.description
            }
          : skill
      }),
    [installedSkills, marketplaceSkills]
  )
  const normalizedQuestion = question.trim()
  const selected = useMemo(
    () => new Set(selectedSkillIds.map(canonicalSomaSkillId)),
    [selectedSkillIds]
  )
  const installedMarketplaceIds = useMemo(
    () =>
      new Set(
        installedSkills
          .map((skill) => {
            const marketplaceSkill = findSomaMarketplaceSkill(skill, marketplaceSkills)
            return marketplaceSkill ? canonicalSomaSkillId(marketplaceSkill.id) : undefined
          })
          .filter((id): id is string => Boolean(id))
      ),
    [installedSkills, marketplaceSkills]
  )
  const marketplaceById = useMemo(
    () => new Map(marketplaceSkills.map((skill) => [canonicalSomaSkillId(skill.id), skill])),
    [marketplaceSkills]
  )
  const bundledSkillIds = useMemo(
    () => new Set(SOMA_BUNDLED_SKILLS.map((skill) => canonicalSomaSkillId(skill.id))),
    []
  )
  const preinstalledSkillIds = useMemo(
    () => new Set(Array.from(SOMA_PREINSTALLED_SKILL_ID_SET, canonicalSomaSkillId)),
    []
  )
  const installedSuggestionPool = useMemo(
    () =>
      projectedSkills.filter(
        (skill) =>
          skill.enabled &&
          skill.available !== false &&
          !selected.has(canonicalSomaSkillId(skill.id))
      ),
    [projectedSkills, selected]
  )
  const remoteSuggestionPool = useMemo(
    () =>
      marketplaceSkills
        .filter((skill) => {
          const id = canonicalSomaSkillId(skill.id)
          return skill.available !== false && !installedMarketplaceIds.has(id) && !selected.has(id)
        })
        .map((skill): SkillView => ({
          id: skill.id,
          name: skill.id,
          displayName: skill.name,
          description: skill.description,
          source: 'imported',
          updatedAt: '',
          enabled: true
        })),
    [installedMarketplaceIds, marketplaceSkills, selected]
  )
  const suggestedSkills = useMemo(() => {
    if (normalizedQuestion.length < 6) return []
    const installed = matchSomaSkills(normalizedQuestion, installedSuggestionPool, 2)
    const installedIds = new Set(installed.map((skill) => canonicalSomaSkillId(skill.id)))
    const remote = matchSomaSkills(normalizedQuestion, remoteSuggestionPool, 2, {
      minimumScore: 4
    }).filter((skill) => !installedIds.has(canonicalSomaSkillId(skill.id)))
    return [...installed, ...remote].slice(0, 2)
  }, [installedSuggestionPool, normalizedQuestion, remoteSuggestionPool])
  const suggestedConnectors = useMemo(
    () =>
      normalizedQuestion.length < 6 ? [] : matchSomaConnectors(normalizedQuestion, connectors, 2),
    [connectors, normalizedQuestion]
  )
  const { confirmInstall, installConfirmation } = useSomaSkillInstallConfirmation()

  const prepareRemoteSkill = useCallback(
    async (
      marketplaceId: string,
      options: Readonly<{
        automatic?: boolean
        skillName?: string
        skipConfirmation?: boolean
      }> = {}
    ): Promise<void> => {
      const canonicalMarketplaceId = canonicalSomaSkillId(marketplaceId)
      const failPreparation = (message: string): void => {
        setPreparationError(message)
        setFailedPreparation({
          marketplaceId: canonicalMarketplaceId,
          skillName: options.skillName
        })
        if (options.automatic) setAutoPreparation(undefined)
      }
      if (!options.automatic && !options.skipConfirmation) {
        const confirmed = await confirmInstall({
          name: options.skillName ?? marketplaceId,
          source: bundledSkillIds.has(canonicalMarketplaceId) ? 'bundled' : 'marketplace'
        })
        if (!confirmed) return
      }
      setPreparingMarketplaceId(canonicalMarketplaceId)
      setPreparationError(undefined)
      setFailedPreparation(undefined)
      setAutoPreparation(
        options.automatic
          ? { phase: 'preparing', name: options.skillName ?? marketplaceId }
          : undefined
      )
      try {
        const result = await installSomaSkill(canonicalMarketplaceId, {
          preferredSource: preinstalledSkillIds.has(canonicalMarketplaceId) ? 'bundled' : 'auto',
          ensureEnabled: true,
          displayName: options.skillName ?? marketplaceById.get(canonicalMarketplaceId)?.name
        })
        if (!result.ok) {
          failPreparation(presentSomaSkillInstallFailure(result.failure, t))
          return
        }
        if (!result.skill || result.skill.available === false) {
          failPreparation(t('Skill was added, but it could not be attached to this draft.'))
          return
        }
        onAddSkill(result.skill)
        if (options.automatic) {
          setAutoPreparation({
            phase: 'added',
            name:
              findSomaMarketplaceSkill(result.skill, marketplaceSkills)?.name ??
              options.skillName ??
              marketplaceId
          })
        }
        window.dispatchEvent(new CustomEvent(FOCUS_COMPOSER_EVENT))
      } catch {
        failPreparation(t('Soma could not prepare this Skill. Try again.'))
      } finally {
        setPreparingMarketplaceId(undefined)
      }
    },
    [
      bundledSkillIds,
      confirmInstall,
      marketplaceById,
      marketplaceSkills,
      onAddSkill,
      preinstalledSkillIds,
      t
    ]
  )

  if (
    disabled ||
    (suggestedSkills.length === 0 &&
      suggestedConnectors.length === 0 &&
      !autoPreparation &&
      !preparationError)
  ) {
    return null
  }

  return (
    <div className="mt-2 px-1 md:px-3">
      {installConfirmation}
      {autoPreparation ? (
        <div
          data-testid="composer-skill-auto-preparation"
          role="status"
          aria-live="polite"
          className="mb-1.5 flex items-center gap-1.5 text-xs text-text-200"
        >
          {autoPreparation.phase === 'preparing' ? (
            <LoaderCircle className="size-3 animate-spin" aria-hidden="true" />
          ) : (
            <BookMarked className="size-3 text-primary" aria-hidden="true" />
          )}
          <span>
            {autoPreparation.phase === 'preparing'
              ? t('Preparing {{name}} for this task…', { name: autoPreparation.name })
              : t('Added {{name}} for this task. You can review it before sending.', {
                  name: autoPreparation.name
                })}
          </span>
        </div>
      ) : null}
      <div
        data-testid="composer-resource-recommendations"
        className="flex flex-wrap items-center gap-1.5 text-xs text-text-300"
      >
        <span className="mr-0.5">{t('Suggested for this question')}</span>
        {suggestedSkills.map((skill) => {
          const name = presentSkillName(skill)
          const marketplace = marketplaceById.get(canonicalSomaSkillId(skill.id))
          const preparing = preparingMarketplaceId === skill.id
          return (
            <button
              key={`skill:${skill.id}`}
              type="button"
              disabled={preparingMarketplaceId === skill.id}
              onClick={() => {
                if (marketplace && !installedMarketplaceIds.has(marketplace.id)) {
                  void prepareRemoteSkill(marketplace.id)
                } else {
                  onAddSkill(skill)
                }
              }}
              className="inline-flex h-6 items-center gap-1 rounded-full border border-border-300 bg-bg-000 px-2 text-xs text-text-100 hover:border-border-200 hover:text-text-000 focus-visible:keyboard-focus disabled:cursor-wait disabled:opacity-70"
              aria-label={t('Add suggested skill {{name}}', { name })}
            >
              {preparing ? (
                <LoaderCircle className="size-3 animate-spin" aria-hidden="true" />
              ) : (
                <BookMarked className="size-3" strokeWidth={1.8} aria-hidden="true" />
              )}
              <span className="max-w-40 truncate">{name}</span>
              {preparing ? null : <Plus className="size-3 text-text-300" aria-hidden="true" />}
            </button>
          )
        })}
        {suggestedConnectors.map((connector) => {
          const name = presentConnectorName(connector)
          return (
            <button
              key={`connector:${connector.id}`}
              type="button"
              onClick={() => onOpenConnector(connector)}
              className="inline-flex h-6 items-center gap-1 rounded-full border border-border-300 bg-bg-000 px-2 text-xs text-text-100 hover:border-border-200 hover:text-text-000 focus-visible:keyboard-focus"
              aria-label={t('Review suggested data source {{name}}', { name })}
            >
              <Database className="size-3" strokeWidth={1.8} aria-hidden="true" />
              <span className="max-w-40 truncate">{name}</span>
              <span className="text-xs text-text-300">
                {connector.enabled ? t('Ready') : t('Needs enabling')}
              </span>
            </button>
          )
        })}
      </div>
      {preparationError &&
      (!failedPreparation ||
        !installedMarketplaceIds.has(canonicalSomaSkillId(failedPreparation.marketplaceId))) ? (
        <p
          role="alert"
          className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-danger-000"
        >
          <span>{preparationError}</span>
          {failedPreparation ? (
            <button
              type="button"
              data-testid="composer-skill-preparation-retry"
              disabled={Boolean(preparingMarketplaceId)}
              onClick={() =>
                void prepareRemoteSkill(failedPreparation.marketplaceId, {
                  skipConfirmation: true,
                  skillName: failedPreparation.skillName
                })
              }
              className="font-medium underline underline-offset-2 hover:no-underline disabled:cursor-not-allowed disabled:opacity-50"
            >
              {preparingMarketplaceId ? t('Retrying…') : t('Retry')}
            </button>
          ) : null}
        </p>
      ) : null}
    </div>
  )
}
