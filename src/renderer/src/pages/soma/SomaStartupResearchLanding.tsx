import { useEffect, useRef } from 'react'

import { useNavigationStore } from '@/stores/navigation-store'
import { useProjectStore } from '@/stores/project-store'

// Every app launch opens on New research, matching the product's one-entry model. The persisted
// Soma page (Projects, Skills, …) must not decide the startup destination. This runs once per launch
// after the authoritative catalogs are ready, and never overrides a deep link or notification that
// already selected a workspace destination.
export const SomaStartupResearchLanding = (): null => {
  const projectsLoaded = useProjectStore((state) => state.isLoaded)
  const projectLoadError = useProjectStore((state) => state.loadError)
  const attempted = useRef(false)

  useEffect(() => {
    if (attempted.current || !projectsLoaded) return
    attempted.current = true

    if (projectLoadError) return

    const navigation = useNavigationStore.getState()
    if (navigation.view !== 'home' || navigation.explicitNavigationRevision > 0) return

    navigation.openGlobalResearchDraft('automatic')
  }, [projectLoadError, projectsLoaded])

  return null
}
