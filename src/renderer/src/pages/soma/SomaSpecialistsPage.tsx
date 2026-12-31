import { useTranslation } from 'react-i18next'

import { SpecialistsPanel } from '@/pages/settings/SpecialistsPanel'

import { SomaPageShell } from './SomaPageShell'
import { SOMA_PAGE_SUBTITLE_CLASS, SOMA_PAGE_TITLE_CLASS } from './soma-page-typography'
import { useSomaSpecialistLibraryStore } from './soma-specialist-library'

const viewKey = (
  view: ReturnType<typeof useSomaSpecialistLibraryStore.getState>['view']
): string => {
  switch (view.kind) {
    case 'edit':
    case 'builtin':
    case 'export':
      return `${view.kind}:${view.id}`
    case 'marketplace-release':
      return `${view.kind}:${view.sourceId}:${view.id}:${view.version}`
    case 'create':
      return view.draft ? 'create:draft' : 'create'
    case 'list':
    case 'import':
    case 'marketplace':
      return view.kind
  }
}

export const SomaSpecialistsPage = (): React.JSX.Element => {
  const { t } = useTranslation()
  const view = useSomaSpecialistLibraryStore((state) => state.view)
  const setView = useSomaSpecialistLibraryStore((state) => state.setView)

  return (
    <SomaPageShell scrollResetKey={`specialists:${viewKey(view)}`}>
      <div className="@container/specialists mx-auto w-full min-w-0 max-w-[1180px] px-5 pb-20 pt-6 sm:px-7 lg:px-8">
        {view.kind === 'list' ? (
          <header className="pb-5">
            <h1 className={SOMA_PAGE_TITLE_CLASS}>{t('Research specialists')}</h1>
            <p className={SOMA_PAGE_SUBTITLE_CLASS}>
              {t(
                'Choose a specialist by research method, data need, or review task. A specialist brings its Skills and connectors into the study.'
              )}
            </p>
          </header>
        ) : null}
        <SpecialistsPanel appearance="library" view={view} onNavigate={setView} />
      </div>
    </SomaPageShell>
  )
}
