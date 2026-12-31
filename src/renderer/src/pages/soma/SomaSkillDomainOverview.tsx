import { LoaderCircle } from 'lucide-react'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'

import {
  presentSomaSkillGroupDomainId,
  type SomaSkillGroupDefinition,
  type SomaSkillNavigationEntry
} from './soma-skill-group-catalog'
import { canonicalSomaSkillId } from './resource-catalog'
import { countMissingInstallableGroupSkills } from './soma-skill-counts'
import { SomaSkillPackageIcon } from './soma-skill-package-icons'

const cardClassName =
  'soma-library-card group/card relative flex h-full min-w-0 items-start overflow-hidden px-3 py-3 text-left [contain-intrinsic-size:auto_80px] [content-visibility:auto]'

const installGroupButtonClassName =
  'relative z-20 inline-flex h-6 shrink-0 items-center gap-1 rounded-[5px] px-1.5 text-xs font-medium leading-4 text-text-300 transition-colors hover:bg-bg-200/65 hover:text-primary disabled:cursor-not-allowed disabled:opacity-45'

const installGroupStatusClassName =
  'pointer-events-none relative z-20 inline-flex h-6 shrink-0 items-center rounded-[5px] px-1.5 text-xs font-medium leading-4 text-primary/80'

const unavailableGroupStatusClassName =
  'pointer-events-none relative z-20 inline-flex h-6 shrink-0 items-center rounded-[5px] px-1.5 text-xs font-medium leading-4 text-text-300'

export const SomaSkillDomainOverview = ({
  groups,
  preinstalled,
  installedSkillIds,
  installableSkillIds,
  unavailableSkillIds = [],
  installingGroupId,
  groupInstallProgress,
  onOpenGroup,
  onOpenPreinstalled,
  onInstallGroup,
  otherSkills,
  onOpenOtherSkills
}: {
  groups: readonly SomaSkillGroupDefinition[]
  preinstalled: SomaSkillNavigationEntry
  installedSkillIds: readonly string[]
  installableSkillIds: readonly string[]
  unavailableSkillIds?: readonly string[]
  installingGroupId?: string
  groupInstallProgress?: { completed: number; total: number }
  onOpenGroup: (groupId: string) => void
  onOpenPreinstalled: () => void
  onInstallGroup: (groupId: string) => void
  /** Installed or installable Skills the current release has not filed under a package. */
  otherSkills?: { total: number; installed: number }
  onOpenOtherSkills?: () => void
}): React.JSX.Element => {
  const { t } = useTranslation()
  const installedIds = useMemo(
    () => new Set(installedSkillIds.map(canonicalSomaSkillId)),
    [installedSkillIds]
  )
  const unavailableIds = useMemo(
    () => new Set(unavailableSkillIds.map(canonicalSomaSkillId)),
    [unavailableSkillIds]
  )
  // A group can name a Skill that this desktop build cannot resolve at all. It is neither
  // installable nor explicitly unavailable, but it still must prevent a false "Installed" badge.
  const knownSkillIds = useMemo(
    () =>
      new Set(
        [
          ...installableSkillIds,
          ...installedSkillIds,
          ...unavailableSkillIds,
          ...preinstalled.skillIds
        ].map(canonicalSomaSkillId)
      ),
    [installableSkillIds, installedSkillIds, preinstalled.skillIds, unavailableSkillIds]
  )
  const installedCount = (skillIds: readonly string[]): number =>
    skillIds.reduce(
      (total, skillId) => (installedIds.has(canonicalSomaSkillId(skillId)) ? total + 1 : total),
      0
    )
  const preinstalledInstalled = installedCount(preinstalled.skillIds)

  return (
    <div data-testid="skill-domain-overview" className="min-w-0">
      <div className="grid min-w-0 grid-cols-1 items-stretch gap-3 md:grid-cols-2">
        <article data-testid="skill-domain-card-preinstalled" className={cardClassName}>
          <button
            type="button"
            aria-label={t('Core preinstalled')}
            data-testid="skill-domain-open-preinstalled"
            onClick={onOpenPreinstalled}
            className="absolute inset-0 z-10 rounded-[inherit] outline-none focus-visible:bg-bg-100/65 focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-primary/35"
          />
          <div className="flex w-full min-w-0 items-start gap-3">
            <SomaSkillPackageIcon
              packageId="research-foundation"
              domainId="methods"
              className="mt-0.5 size-9 shrink-0 rounded-[9px]"
            />
            <div className="min-w-0 flex-1">
              <span className="line-clamp-1 block text-[13.5px] font-semibold leading-[1.45] tracking-[-0.014em] text-text-000">
                {t('Core preinstalled')}
              </span>
              <p className="mt-0.5 line-clamp-1 text-[12px] leading-[1.55] text-text-000/55">
                {t('{{value}} Skills', { value: preinstalled.count })}
              </p>
              {preinstalledInstalled > 0 ? (
                <span className="mt-1 block text-xs leading-4 tabular-nums text-text-000/40">
                  {t('{{installed}}/{{total}} installed', {
                    installed: preinstalledInstalled,
                    total: preinstalled.count
                  })}
                </span>
              ) : null}
            </div>
          </div>
        </article>

        {groups.map((group) => {
          const installed = installedCount(group.skillIds)
          const missing = countMissingInstallableGroupSkills(
            group.skillIds,
            installableSkillIds,
            installedIds
          )
          const unavailable = group.skillIds.filter((skillId) => {
            const id = canonicalSomaSkillId(skillId)
            // A Skill that is present on disk but rejected by the runtime is not installed in any
            // usable sense. Counting it as installed would label a broken package as complete.
            return unavailableIds.has(id)
          }).length
          const unresolved = group.skillIds.filter(
            (skillId) => !knownSkillIds.has(canonicalSomaSkillId(skillId))
          ).length
          const unavailableOrUnresolved = unavailable + unresolved
          const installing = installingGroupId === group.id
          // `missing` excludes IDs that ship with the app or cannot be resolved. A package is only
          // complete when no installable and no known-unavailable member is left behind.
          const fullyInstalled = missing === 0 && unavailableOrUnresolved === 0 && installed > 0
          return (
            <article
              key={group.id}
              data-testid={'skill-domain-card-' + group.id}
              className={cardClassName}
            >
              <button
                type="button"
                aria-label={group.name}
                data-testid={'skill-domain-open-' + group.id}
                onClick={() => onOpenGroup(group.id)}
                className="absolute inset-0 z-10 rounded-[inherit] outline-none focus-visible:bg-bg-100/65 focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-primary/35"
              />
              <div className="flex w-full min-w-0 items-start gap-3">
                <SomaSkillPackageIcon
                  packageId={group.id}
                  domainId={presentSomaSkillGroupDomainId(group)}
                  className="mt-0.5 size-9 shrink-0 rounded-[9px]"
                />
                <div className="min-w-0 flex-1">
                  <span className="line-clamp-1 block text-[13.5px] font-semibold leading-[1.45] tracking-[-0.014em] text-text-000">
                    {group.name}
                  </span>
                  <p className="mt-0.5 line-clamp-1 text-[12px] leading-[1.55] text-text-000/55">
                    {group.category} · {t('{{value}} Skills', { value: group.count })}
                  </p>
                  {installed > 0 ? (
                    <span className="mt-1 block text-xs leading-4 tabular-nums text-text-000/40">
                      {t('{{installed}}/{{total}} installed', {
                        installed,
                        total: group.count
                      })}
                    </span>
                  ) : null}
                </div>
                {missing > 0 ? (
                  <button
                    type="button"
                    data-testid={'skill-group-install-' + group.id}
                    disabled={installingGroupId !== undefined}
                    onClick={() => onInstallGroup(group.id)}
                    aria-label={t('Install group') + ': ' + group.name}
                    title={
                      installing && groupInstallProgress
                        ? t('Install group') +
                          ' ' +
                          groupInstallProgress.completed +
                          '/' +
                          groupInstallProgress.total
                        : t('Install group')
                    }
                    className={installGroupButtonClassName + ' mt-0.5'}
                  >
                    {installing ? (
                      <LoaderCircle className="size-3 animate-spin" aria-hidden="true" />
                    ) : null}
                    <span>{installing ? t('Installing…') : t('Install')}</span>
                  </button>
                ) : unavailableOrUnresolved > 0 ? (
                  <span
                    data-testid={'skill-group-unavailable-' + group.id}
                    className={unavailableGroupStatusClassName + ' mt-0.5'}
                  >
                    {t('Unavailable')} {unavailableOrUnresolved}
                  </span>
                ) : fullyInstalled ? (
                  <span
                    data-testid={'skill-group-installed-' + group.id}
                    className={installGroupStatusClassName + ' mt-0.5'}
                  >
                    {t('Installed')}
                  </span>
                ) : null}
              </div>
            </article>
          )
        })}

        {otherSkills && otherSkills.total > 0 && onOpenOtherSkills ? (
          <article data-testid="skill-domain-card-other-skills" className={cardClassName}>
            <button
              type="button"
              aria-label={t('Other Skills')}
              data-testid="skill-domain-open-other-skills"
              onClick={onOpenOtherSkills}
              className="absolute inset-0 z-10 rounded-[inherit] outline-none focus-visible:bg-bg-100/65 focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-primary/35"
            />
            <div className="flex w-full min-w-0 items-start gap-3">
              <SomaSkillPackageIcon
                packageId="other-skills"
                domainId="methods"
                className="mt-0.5 size-9 shrink-0 rounded-[9px]"
              />
              <div className="min-w-0 flex-1">
                <span className="line-clamp-1 block text-[13.5px] font-semibold leading-[1.45] tracking-[-0.014em] text-text-000">
                  {t('Other Skills')}
                </span>
                <p className="mt-0.5 line-clamp-1 text-[12px] leading-[1.55] text-text-000/55">
                  {t('Not assigned to a package')} ·{' '}
                  {t('{{value}} Skills', { value: otherSkills.total })}
                </p>
                {otherSkills.installed > 0 ? (
                  <span className="mt-1 block text-xs leading-4 tabular-nums text-text-000/40">
                    {t('{{installed}}/{{total}} installed', {
                      installed: otherSkills.installed,
                      total: otherSkills.total
                    })}
                  </span>
                ) : null}
              </div>
            </div>
          </article>
        ) : null}
      </div>
    </div>
  )
}
