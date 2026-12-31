import type { SkillView } from '../../../../shared/settings'
import { docToSkillIds, docToText, type ComposerDoc } from '@/pages/workspace/composer/composer-doc'

import { presentSomaSkillName } from './soma-skill-name'
import { canonicalSomaSkillId, collapseSomaInstalledSkillDuplicates } from './resource-catalog'

export const SOMA_NAVIGATION_STORAGE_KEY = 'soma.product.navigation.v1'
export const SOMA_RESEARCH_RECOVERY_STORAGE_KEY = 'soma.product.research-draft-recovery.v1'

type LegacyResearchDraft = {
  question: string
  projectId?: string
  skillIds: string[]
}

export type SomaResearchRecoveryDraft = LegacyResearchDraft & {
  version: 1
  createdAt: number
}

export type SomaResearchUnavailableSkill = {
  id: string
  label: string
  reason: 'disabled' | 'unavailable' | 'missing'
}

export type SomaResearchRecoveryDocPlan = {
  doc: ComposerDoc
  restoredSkillIds: string[]
  unavailableSkills: SomaResearchUnavailableSkill[]
  noticeText?: string
}

type RecoverableProject = {
  id: string
  updatedAt: number
  archivedAt?: number
}

const recoveryObservers = new Set<() => void>()

export const observeSomaResearchRecovery = (observer: () => void): (() => void) => {
  recoveryObservers.add(observer)
  return () => {
    recoveryObservers.delete(observer)
  }
}

const notifySomaResearchRecoveryChanged = (): void => {
  for (const observer of recoveryObservers) observer()
}

const normalizedLegacyDraft = (value: unknown): LegacyResearchDraft | undefined => {
  if (value === null || typeof value !== 'object') return undefined
  const draft = value as { question?: unknown; projectId?: unknown; skillIds?: unknown }
  return {
    question: typeof draft.question === 'string' ? draft.question : '',
    projectId: typeof draft.projectId === 'string' ? draft.projectId : undefined,
    skillIds: Array.isArray(draft.skillIds)
      ? [...new Set(draft.skillIds.filter((id): id is string => typeof id === 'string'))]
      : []
  }
}

const hasDraftContent = (draft: LegacyResearchDraft): boolean =>
  draft.question.trim().length > 0 || draft.skillIds.length > 0

export const readSomaResearchRecovery = (): SomaResearchRecoveryDraft | undefined => {
  if (typeof window === 'undefined') return undefined
  try {
    const raw = window.localStorage.getItem(SOMA_RESEARCH_RECOVERY_STORAGE_KEY)
    if (!raw) return undefined
    const parsed = JSON.parse(raw) as Partial<SomaResearchRecoveryDraft>
    const draft = normalizedLegacyDraft(parsed)
    if (
      parsed.version !== 1 ||
      typeof parsed.createdAt !== 'number' ||
      !draft ||
      !hasDraftContent(draft)
    ) {
      return undefined
    }
    return { ...draft, version: 1, createdAt: parsed.createdAt }
  } catch {
    return undefined
  }
}

export const clearSomaResearchRecovery = (expectedCreatedAt?: number): void => {
  if (typeof window === 'undefined') return
  try {
    if (expectedCreatedAt !== undefined) {
      const current = readSomaResearchRecovery()
      if (current?.createdAt !== expectedCreatedAt) return
    }
    window.localStorage.removeItem(SOMA_RESEARCH_RECOVERY_STORAGE_KEY)
    notifySomaResearchRecoveryChanged()
  } catch {
    // The recovery record is retained when storage cannot be updated.
  }
}

// Retargeting is only used after an explicit user choice. It preserves the recovered content and
// creation identity, then lets the normal durable handoff restore it into the selected Project.
export const retargetSomaResearchRecovery = (
  expectedCreatedAt: number,
  projectId: string
): boolean => {
  if (typeof window === 'undefined' || projectId.length === 0) return false
  const current = readSomaResearchRecovery()
  if (!current || current.createdAt !== expectedCreatedAt) return false
  try {
    window.localStorage.setItem(
      SOMA_RESEARCH_RECOVERY_STORAGE_KEY,
      JSON.stringify({ ...current, projectId } satisfies SomaResearchRecoveryDraft)
    )
    notifySomaResearchRecoveryChanged()
    return true
  } catch {
    return false
  }
}

// The old New Research launcher persisted its draft inside the navigation record. Move that value
// into a dedicated recovery record before the new navigation format overwrites the old field. The
// draft is never sent from here; it is restored into an editable native composer later.
export const migrateLegacySomaResearchNavigation = (raw: string | undefined | null): void => {
  if (typeof window === 'undefined' || !raw) return
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>
    if (!Object.prototype.hasOwnProperty.call(parsed, 'researchDraft')) return

    const legacy = normalizedLegacyDraft(parsed.researchDraft)
    if (legacy && hasDraftContent(legacy) && !readSomaResearchRecovery()) {
      window.localStorage.setItem(
        SOMA_RESEARCH_RECOVERY_STORAGE_KEY,
        JSON.stringify({
          version: 1,
          createdAt: Date.now(),
          question: legacy.question,
          ...(legacy.projectId ? { projectId: legacy.projectId } : {}),
          skillIds: legacy.skillIds
        } satisfies SomaResearchRecoveryDraft)
      )
    }

    delete parsed.researchDraft
    window.localStorage.setItem(SOMA_NAVIGATION_STORAGE_KEY, JSON.stringify(parsed))
    notifySomaResearchRecoveryChanged()
  } catch {
    // Leave the original record untouched so a later launch can retry the migration.
  }
}

export const resolveSomaResearchRecoveryProjectId = (
  recovery: SomaResearchRecoveryDraft,
  projects: readonly RecoverableProject[]
): string | undefined => {
  const activeProjects = projects.filter((project) => project.archivedAt === undefined)
  if (recovery.projectId) {
    return activeProjects.some((project) => project.id === recovery.projectId)
      ? recovery.projectId
      : undefined
  }
  // A legacy record without its original Project must remain parked. Choosing the newest Project
  // here would silently move an old research question into unrelated work.
  return undefined
}

export const buildSomaResearchRecoveryDoc = (
  recovery: SomaResearchRecoveryDraft,
  skills: readonly SkillView[]
): SomaResearchRecoveryDocPlan | undefined => {
  const installedSkills = collapseSomaInstalledSkillDuplicates(skills)
  const catalogSkills = new Map(
    installedSkills.map((skill) => [canonicalSomaSkillId(skill.id), skill])
  )
  const availableSkills = new Map(
    installedSkills
      .filter((skill) => skill.available !== false && skill.enabled)
      .map((skill) => [canonicalSomaSkillId(skill.id), skill])
  )
  const selectedSkills = recovery.skillIds.flatMap((id) => {
    const skill = availableSkills.get(canonicalSomaSkillId(id))
    return skill ? [skill] : []
  })
  const unavailableSkills = recovery.skillIds.flatMap((id): SomaResearchUnavailableSkill[] => {
    const canonicalId = canonicalSomaSkillId(id)
    if (availableSkills.has(canonicalId)) return []
    const skill = catalogSkills.get(canonicalId)
    if (!skill) return [{ id, label: id, reason: 'missing' }]
    return [
      {
        id,
        label: presentSomaSkillName(skill),
        reason: skill.available === false ? 'unavailable' : 'disabled'
      }
    ]
  })
  const question = recovery.question.trim()
  if (selectedSkills.length === 0 && !question && unavailableSkills.length === 0) return undefined

  const noticeText =
    unavailableSkills.length > 0
      ? `[旧版草稿恢复提示：以下技能当前不可用，未加入草稿：${unavailableSkills
          .map((skill) => skill.label)
          .join('、')}。请在科研技能库启用或重新安装后再添加。]`
      : undefined

  return {
    doc: {
      nodes: [
        ...selectedSkills.map((skill) => ({
          type: 'skill' as const,
          id: skill.id,
          name: presentSomaSkillName(skill)
        })),
        ...(selectedSkills.length > 0 && question ? [{ type: 'text' as const, text: ' ' }] : []),
        ...(question ? [{ type: 'text' as const, text: question }] : []),
        ...(noticeText
          ? [
              {
                type: 'text' as const,
                text: `${question || selectedSkills.length > 0 ? '\n\n' : ''}${noticeText}`
              }
            ]
          : [])
      ]
    },
    restoredSkillIds: selectedSkills.map((skill) => skill.id),
    unavailableSkills,
    ...(noticeText ? { noticeText } : {})
  }
}

// Confirms that a persisted composer document contains the recovered content, not merely that a
// navigation request was emitted. A delayed preview-leave confirmation can therefore keep the
// recovery record alive until the actual draft has landed in storage.
export const composerDocContainsSomaResearchRecovery = (
  doc: ComposerDoc,
  recovery: SomaResearchRecoveryDraft,
  plan: SomaResearchRecoveryDocPlan
): boolean => {
  const text = docToText(doc)
  const question = recovery.question.trim()
  if (question && !text.includes(question)) return false
  if (plan.noticeText && !text.includes(plan.noticeText)) return false
  const skillIds = new Set(docToSkillIds(doc))
  return plan.restoredSkillIds.every((id) => skillIds.has(id))
}
