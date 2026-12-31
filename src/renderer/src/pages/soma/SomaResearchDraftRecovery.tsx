import { useEffect, useMemo, useRef, useState } from 'react'

import { observeSomaResearchPrefillConsumed, useNavigationStore } from '@/stores/navigation-store'
import { useProjectStore } from '@/stores/project-store'
import { useSettingsStore } from '@/stores/settings-store'
import { observePersistedComposerDrafts } from '@/pages/workspace/composer-draft-storage'

import {
  buildSomaResearchRecoveryDoc,
  clearSomaResearchRecovery,
  composerDocContainsSomaResearchRecovery,
  observeSomaResearchRecovery,
  readSomaResearchRecovery,
  resolveSomaResearchRecoveryProjectId
} from './soma-research-recovery'

// Repairs drafts persisted by the retired New Research launcher. Recovery is deliberately a draft
// handoff only: it never sends a message, and it waits for the original Project rather than moving
// research data into a different Project.
export const SomaResearchDraftRecovery = (): null => {
  const [recovery, setRecovery] = useState(() => readSomaResearchRecovery())
  const projects = useProjectStore((state) => state.projects)
  const projectsLoaded = useProjectStore((state) => state.isLoaded)
  const loadProjects = useProjectStore((state) => state.loadProjects)
  const skills = useSettingsStore((state) => state.skills)
  const skillsLoaded = useSettingsStore((state) => state.skillsLoaded)
  const loadSkills = useSettingsStore((state) => state.loadSkills)
  const startSomaResearchDraft = useNavigationStore((state) => state.startSomaResearchDraft)
  const attemptedRecoveryKey = useRef<string | undefined>(undefined)
  const attemptedCreatedAt = useRef<number | undefined>(undefined)
  const appliedCreatedAt = useRef<number | undefined>(undefined)
  const recoveryKey = recovery ? `${recovery.createdAt}:${recovery.projectId ?? ''}` : undefined

  useEffect(() => {
    const syncRecovery = (): void => setRecovery(readSomaResearchRecovery())
    const unsubscribe = observeSomaResearchRecovery(syncRecovery)
    return unsubscribe
  }, [])

  const projectId = useMemo(
    () => (recovery ? resolveSomaResearchRecoveryProjectId(recovery, projects) : undefined),
    [projects, recovery]
  )
  const plan = useMemo(
    () => (recovery ? buildSomaResearchRecoveryDoc(recovery, skills) : undefined),
    [recovery, skills]
  )

  useEffect(() => {
    if (!recovery || projectsLoaded) return
    void loadProjects().catch(() => undefined)
  }, [loadProjects, projectsLoaded, recovery])

  useEffect(() => {
    if (!recovery || skillsLoaded) return
    void loadSkills().catch(() => undefined)
  }, [loadSkills, recovery, skillsLoaded])

  useEffect(() => {
    if (!recovery || !projectId || !plan) return
    return observePersistedComposerDrafts((draftProjectId, draftKey, draft) => {
      if (
        attemptedCreatedAt.current !== recovery.createdAt ||
        draftProjectId !== projectId ||
        draftKey !== `new:${projectId}`
      ) {
        return
      }
      const wasApplied = appliedCreatedAt.current === recovery.createdAt
      if (!wasApplied && !composerDocContainsSomaResearchRecovery(draft.doc, recovery, plan)) return
      clearSomaResearchRecovery(recovery.createdAt)
    })
  }, [plan, projectId, recovery, recoveryKey])

  useEffect(() => {
    if (!recovery || !projectId || !plan) return
    return observeSomaResearchPrefillConsumed((consumed) => {
      if (consumed.projectId === projectId && consumed.doc === plan.doc) {
        appliedCreatedAt.current = recovery.createdAt
      }
    })
  }, [plan, projectId, recovery, recoveryKey])

  useEffect(() => {
    if (
      !recovery ||
      !projectsLoaded ||
      !skillsLoaded ||
      attemptedRecoveryKey.current === recoveryKey
    ) {
      return
    }
    if (!projectId || !plan) return
    // A preview-leave confirmation can delay the navigation callback. Mark the attempt now; the
    // persisted-draft observer above is the only place that may clear the recovery record.
    attemptedRecoveryKey.current = recoveryKey
    attemptedCreatedAt.current = recovery.createdAt
    if (!startSomaResearchDraft(projectId, plan.doc, 'automatic')) {
      attemptedRecoveryKey.current = undefined
      attemptedCreatedAt.current = undefined
    }
  }, [plan, projectId, projectsLoaded, recovery, recoveryKey, skillsLoaded, startSomaResearchDraft])

  return null
}
