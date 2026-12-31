import { LoaderCircle, PackagePlus, Plug } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { installSomaSkill, presentSomaSkillInstallFailure } from '@/stores/soma-skill-install-store'
import { useSettingsStore } from '@/stores/settings-store'

import {
  canonicalSomaSkillId,
  presentSomaConnectorIdName,
  presentSomaSkillIdName
} from './resource-catalog'
import { openSomaSkillDetail } from './soma-resource-search-intent'
import { isSomaSpecialistExclusiveSkillId } from './soma-specialist-skill-presentation'
import { findSomaSkillUniverseEntry } from './soma-skill-universe'
import { useSomaSkillInstallConfirmation } from './SomaSkillInstallConfirmDialog'

export type SomaSpecialistDependencyRecord = {
  id?: string
  displayName?: string
  skillIds?: readonly string[]
  localSkillIds?: readonly string[]
  connectorIds?: readonly string[]
  requiredConnectorIds?: readonly string[]
  optionalConnectorIds?: readonly string[]
  unresolved?: readonly string[]
}

export type SomaSpecialistDependenciesDocument = {
  version?: number
  specialists?: readonly SomaSpecialistDependencyRecord[]
}

export type SomaSpecialistDependencyView = {
  skillTotal: number
  localSkillTotal: number
  connectorTotal: number
  missingSkillIds: readonly string[]
  missingConnectorIds: readonly string[]
  requiredConnectorIds: readonly string[]
  optionalConnectorIds: readonly string[]
  missingOptionalConnectorIds: readonly string[]
  hasDependencyData: boolean
}

const stringArray = (value: unknown): readonly string[] =>
  Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
    : []

// The generated dependency file is data, not a trusted module shape. Normalizing it here keeps a
// partial or stale document from crashing the Specialist detail page.
// eslint-disable-next-line react-refresh/only-export-components
export const normalizeSomaSpecialistDependencies = (
  document: unknown
): SomaSpecialistDependenciesDocument => {
  if (!document || typeof document !== 'object') return { specialists: [] }
  const specialists = (document as { specialists?: unknown }).specialists
  if (!Array.isArray(specialists)) return { specialists: [] }
  return {
    specialists: specialists.flatMap((entry): SomaSpecialistDependencyRecord[] => {
      if (!entry || typeof entry !== 'object') return []
      const record = entry as Record<string, unknown>
      if (typeof record.id !== 'string' || record.id.trim().length === 0) return []
      return [
        {
          id: record.id,
          ...(typeof record.displayName === 'string' ? { displayName: record.displayName } : {}),
          ...(Array.isArray(record.skillIds) ? { skillIds: stringArray(record.skillIds) } : {}),
          ...(Array.isArray(record.localSkillIds)
            ? { localSkillIds: stringArray(record.localSkillIds) }
            : {}),
          ...(Array.isArray(record.connectorIds)
            ? { connectorIds: stringArray(record.connectorIds) }
            : {}),
          ...(Array.isArray(record.requiredConnectorIds)
            ? { requiredConnectorIds: stringArray(record.requiredConnectorIds) }
            : {}),
          ...(Array.isArray(record.optionalConnectorIds)
            ? { optionalConnectorIds: stringArray(record.optionalConnectorIds) }
            : {}),
          ...(Array.isArray(record.unresolved)
            ? { unresolved: stringArray(record.unresolved) }
            : {})
        }
      ]
    })
  }
}

// A missing or temporarily unreadable dependency file must not break the Specialist detail page.
const dependencyModules = import.meta.glob(
  '../../../../../resources/specialists/dependencies.json',
  { eager: true, import: 'default' }
) as Record<string, unknown>

export const SOMA_SPECIALIST_DEPENDENCIES = normalizeSomaSpecialistDependencies(
  Object.values(dependencyModules)[0]
)

// eslint-disable-next-line react-refresh/only-export-components
export const findSomaSpecialistDependency = (
  document: SomaSpecialistDependenciesDocument | undefined,
  specialistId: string
): SomaSpecialistDependencyRecord | undefined =>
  document?.specialists?.find((entry) => entry.id === specialistId)

// eslint-disable-next-line react-refresh/only-export-components
export const buildSomaSpecialistDependencyView = (input: {
  record?: SomaSpecialistDependencyRecord
  fallbackSkillIds?: readonly string[]
  fallbackConnectorIds?: readonly string[]
  ownedSkillIds?: readonly string[]
  installedSkillIds: ReadonlySet<string>
  connectedConnectorIds: ReadonlySet<string>
}): SomaSpecialistDependencyView => {
  const record = input.record
  const skillIds =
    record?.skillIds !== undefined
      ? stringArray(record.skillIds)
      : stringArray(input.fallbackSkillIds)
  const localCandidates = [
    ...stringArray(record?.localSkillIds),
    ...stringArray(input.ownedSkillIds)
  ]
  const localSkillIds = new Set(
    (localCandidates.length > 0
      ? localCandidates
      : skillIds.filter((skillId) => isSomaSpecialistExclusiveSkillId(skillId))
    ).map(canonicalSomaSkillId)
  )
  const connectorIds =
    record?.connectorIds !== undefined
      ? stringArray(record.connectorIds)
      : stringArray(input.fallbackConnectorIds)
  // Older generated dependency documents did not distinguish optional Connectors. Treat every
  // Connector as required in that format so an older document keeps its conservative readiness
  // behavior until the generated data is refreshed.
  const requiredConnectorIds =
    record?.requiredConnectorIds !== undefined
      ? stringArray(record.requiredConnectorIds)
      : connectorIds
  const optionalConnectorIds =
    record?.optionalConnectorIds !== undefined
      ? stringArray(record.optionalConnectorIds)
      : connectorIds.filter((connectorId) => !requiredConnectorIds.includes(connectorId))
  const installed = new Set([...input.installedSkillIds].map(canonicalSomaSkillId))
  const connected = new Set(
    [...input.connectedConnectorIds].map((connectorId) => connectorId.toLocaleLowerCase())
  )
  const totalSkillIds = new Set([...skillIds, ...localCandidates])
  return {
    skillTotal: totalSkillIds.size,
    localSkillTotal: localSkillIds.size,
    connectorTotal: connectorIds.length,
    missingSkillIds: skillIds.filter((skillId) => {
      const canonical = canonicalSomaSkillId(skillId)
      return !localSkillIds.has(canonical) && !installed.has(canonical)
    }),
    missingConnectorIds: connectorIds.filter(
      (connectorId) =>
        requiredConnectorIds.includes(connectorId) &&
        !connected.has(connectorId.toLocaleLowerCase())
    ),
    requiredConnectorIds,
    optionalConnectorIds,
    missingOptionalConnectorIds: optionalConnectorIds.filter(
      (connectorId) => !connected.has(connectorId.toLocaleLowerCase())
    ),
    hasDependencyData: Boolean(record) || skillIds.length > 0 || connectorIds.length > 0
  }
}

export type SomaInstalledSpecialistDependencyProfile = {
  id: string
  capabilityMode: 'full' | 'selected'
  ownedSkillIds?: readonly string[]
  selectedCapabilities: {
    skillIds: readonly string[]
    connectorIds: readonly string[]
  }
}

// Installed Experts run against their effective capability scope. A full-access Expert does not
// require every Skill declared by the package, and a selected Expert only requires its selected
// Skills. Package-owned Skills are already present even when they do not appear in the global Skill
// catalog. Connectors remain optional until a release explicitly marks one as required.
// eslint-disable-next-line react-refresh/only-export-components
export const buildInstalledSomaSpecialistDependencyView = (input: {
  specialist: SomaInstalledSpecialistDependencyProfile
  installedSkillIds: ReadonlySet<string>
  connectedConnectorIds: ReadonlySet<string>
}): SomaSpecialistDependencyView => {
  const optionalConnectorIds = stringArray(input.specialist.selectedCapabilities.connectorIds)
  const skillIds =
    input.specialist.capabilityMode === 'selected'
      ? stringArray(input.specialist.selectedCapabilities.skillIds)
      : []
  return buildSomaSpecialistDependencyView({
    record: {
      id: input.specialist.id,
      skillIds,
      localSkillIds: stringArray(input.specialist.ownedSkillIds),
      connectorIds: optionalConnectorIds,
      requiredConnectorIds: [],
      optionalConnectorIds
    },
    ownedSkillIds: input.specialist.ownedSkillIds,
    installedSkillIds: input.installedSkillIds,
    connectedConnectorIds: input.connectedConnectorIds
  })
}

export type SomaSpecialistDependencyPanelProps = {
  specialistId: string
  fallbackSkillIds?: readonly string[]
  fallbackConnectorIds?: readonly string[]
  ownedSkillIds?: readonly string[]
  dependencies?: SomaSpecialistDependenciesDocument
}

const dependencyRowClassName =
  'flex min-h-10 items-center justify-between gap-3 border-b border-border-300/40 py-2 last:border-b-0'
const dependencyNameClassName = 'min-w-0 truncate text-[13px] leading-5 text-text-000/78'

export const SomaSpecialistDependencyPanel = ({
  specialistId,
  fallbackSkillIds,
  fallbackConnectorIds,
  ownedSkillIds,
  dependencies = SOMA_SPECIALIST_DEPENDENCIES
}: SomaSpecialistDependencyPanelProps): React.JSX.Element | null => {
  const { t } = useTranslation()
  const skills = useSettingsStore((state) => state.skills)
  const skillsLoaded = useSettingsStore((state) => state.skillsLoaded)
  const loadSkills = useSettingsStore((state) => state.loadSkills)
  const connectors = useSettingsStore((state) => state.connectors)
  const connectorsLoaded = useSettingsStore((state) => state.connectorsLoaded)
  const loadConnectors = useSettingsStore((state) => state.loadConnectors)
  const setConnectorEnabled = useSettingsStore((state) => state.setConnectorEnabled)
  const openSettingsToPanel = useSettingsStore((state) => state.openSettingsToPanel)
  const [pendingSkillId, setPendingSkillId] = useState<string>()
  const [pendingConnectorId, setPendingConnectorId] = useState<string>()
  const [error, setError] = useState<{ message: string; skillId?: string }>()
  const { confirmInstall, installConfirmation } = useSomaSkillInstallConfirmation()

  useEffect(() => {
    if (!skillsLoaded) void loadSkills().catch(() => undefined)
  }, [loadSkills, skillsLoaded])
  useEffect(() => {
    if (!connectorsLoaded) void loadConnectors().catch(() => undefined)
  }, [connectorsLoaded, loadConnectors])

  const installedSkillIds = useMemo(
    () =>
      new Set(
        skills
          .filter((skill) => skill.available !== false)
          .map((skill) => canonicalSomaSkillId(skill.id))
      ),
    [skills]
  )
  const connectedConnectorIds = useMemo(
    () =>
      new Set(
        connectors
          .filter((connector) => connector.enabled)
          .map((connector) => connector.id.toLocaleLowerCase())
      ),
    [connectors]
  )
  const view = useMemo(
    () =>
      buildSomaSpecialistDependencyView({
        record: findSomaSpecialistDependency(dependencies, specialistId),
        fallbackSkillIds,
        fallbackConnectorIds,
        ownedSkillIds,
        installedSkillIds,
        connectedConnectorIds
      }),
    [
      connectedConnectorIds,
      dependencies,
      fallbackConnectorIds,
      fallbackSkillIds,
      installedSkillIds,
      ownedSkillIds,
      specialistId
    ]
  )

  const installSkill = async (skillId: string): Promise<void> => {
    const entry = findSomaSkillUniverseEntry(skillId)
    if (!entry) {
      openSomaSkillDetail(skillId)
      return
    }
    const confirmed = await confirmInstall({
      name: entry.name,
      source: entry.source === 'cloud' ? 'marketplace' : 'bundled'
    })
    if (!confirmed) return
    setPendingSkillId(skillId)
    setError(undefined)
    try {
      const result = await installSomaSkill(entry.id, {
        preferredSource: entry.source === 'preinstalled' ? 'bundled' : 'auto',
        ensureEnabled: true,
        displayName: entry.name,
        description: entry.description
      })
      if (!result.ok) {
        setError({
          message: presentSomaSkillInstallFailure(result.failure, t),
          skillId: entry.id
        })
      }
    } catch {
      setError({
        message: t('Could not install this Skill. Open the Skill marketplace to retry.'),
        skillId: entry.id
      })
    } finally {
      setPendingSkillId(undefined)
    }
  }

  const connectConnector = async (connectorId: string): Promise<void> => {
    if (pendingConnectorId) return
    const connector = connectors.find(
      (candidate) =>
        candidate.id.toLocaleLowerCase() === connectorId.toLocaleLowerCase() ||
        candidate.name.toLocaleLowerCase() === connectorId.toLocaleLowerCase()
    )
    if (!connector) {
      openSettingsToPanel('connectors')
      return
    }
    setPendingConnectorId(connectorId)
    setError(undefined)
    try {
      await setConnectorEnabled(connector.id, true)
    } catch {
      setError({ message: t('Failed to update the Connector status.') })
    } finally {
      setPendingConnectorId(undefined)
    }
  }
  const renderConnectorRow = (connectorId: string, optional: boolean): React.JSX.Element => {
    const pending = pendingConnectorId === connectorId
    const connectorName = presentSomaConnectorIdName(connectorId)
    return (
      <div
        key={`connector:${optional ? 'optional:' : ''}${connectorId}`}
        className={dependencyRowClassName}
      >
        <span className={dependencyNameClassName} title={connectorId}>
          {connectorName}
        </span>
        <Button
          type="button"
          size="xs"
          variant="outline"
          className="shrink-0"
          disabled={pendingConnectorId !== undefined}
          aria-label={`${t('Connect')} ${connectorName}`}
          data-testid={`specialist-connect-connector-${connectorId}`}
          onClick={() => void connectConnector(connectorId)}
        >
          {pending ? (
            <LoaderCircle className="size-3 animate-spin" aria-hidden="true" />
          ) : (
            <Plug className="size-3" aria-hidden="true" />
          )}
          {t('Connect')}
        </Button>
      </div>
    )
  }

  return (
    <section
      data-testid={`specialist-dependencies-${specialistId}`}
      className="mt-10 min-w-0 border-t border-border-300/45 pt-7"
    >
      <h2 className="text-[15px] font-semibold leading-6 tracking-[-0.01em] text-text-000">
        {t('Dependencies')}
      </h2>
      {!view.hasDependencyData ? (
        <p className="mt-2 text-[13px] leading-[22px] text-text-000/55">
          {t('No dependency list is available for this Specialist.')}
        </p>
      ) : (
        <>
          <p
            data-testid={`specialist-dependency-counts-${specialistId}`}
            className="mt-2 text-[13px] leading-[22px] text-text-000/65"
          >
            {t(
              '{{skills}} Skills ({{local}} provided by this Specialist) / {{connectors}} Connectors',
              {
                skills: view.skillTotal,
                local: view.localSkillTotal,
                connectors: view.connectorTotal
              }
            )}
          </p>
          {view.missingSkillIds.length > 0 || view.missingConnectorIds.length > 0 ? (
            <div className="mt-4 min-w-0">
              <p className="mb-1 text-xs font-medium uppercase tracking-[0.08em] text-status-warning-foreground">
                {t('Required setup')}
              </p>
              <div className="mt-1 min-w-0">
                {view.missingSkillIds.map((skillId) => {
                  const entry = findSomaSkillUniverseEntry(skillId)
                  const pending = pendingSkillId === skillId
                  const skillName = entry?.name ?? presentSomaSkillIdName(skillId)
                  return (
                    <div key={`skill:${skillId}`} className={dependencyRowClassName}>
                      <span className={dependencyNameClassName} title={skillId}>
                        {skillName}
                      </span>
                      <Button
                        type="button"
                        size="xs"
                        variant="outline"
                        className="shrink-0"
                        disabled={pendingSkillId === skillId}
                        aria-label={`${t('Install')} ${skillName}`}
                        data-testid={`specialist-install-skill-${skillId}`}
                        onClick={() => void installSkill(skillId)}
                      >
                        {pending ? (
                          <LoaderCircle className="size-3 animate-spin" aria-hidden="true" />
                        ) : (
                          <PackagePlus className="size-3" aria-hidden="true" />
                        )}
                        {t('Install')}
                      </Button>
                    </div>
                  )
                })}
                {view.missingConnectorIds.map((connectorId) =>
                  renderConnectorRow(connectorId, false)
                )}
              </div>
            </div>
          ) : null}
          {view.missingOptionalConnectorIds.length > 0 ? (
            <div className="mt-4 min-w-0">
              <p className="text-xs font-medium uppercase tracking-[0.08em] text-text-000/45">
                {t('Optional Connectors')}
              </p>
              <p className="mt-1 text-[12px] leading-5 text-text-000/50">
                {t('Connect these only when your research task needs their data source.')}
              </p>
              <div className="mt-1 min-w-0">
                {view.missingOptionalConnectorIds.map((connectorId) =>
                  renderConnectorRow(connectorId, true)
                )}
              </div>
            </div>
          ) : null}
          {view.missingSkillIds.length === 0 && view.missingConnectorIds.length === 0 ? (
            <p
              data-testid={`specialist-dependencies-ready-${specialistId}`}
              className="mt-3 text-[13px] leading-[22px] text-text-000/50"
            >
              {t('Required dependencies are available.')}
            </p>
          ) : null}
          {error &&
          (!error.skillId || !installedSkillIds.has(canonicalSomaSkillId(error.skillId))) ? (
            <p role="alert" className="mt-3 text-[12px] leading-[18px] text-danger-000">
              {error.message}
            </p>
          ) : null}
        </>
      )}
      {installConfirmation}
    </section>
  )
}
