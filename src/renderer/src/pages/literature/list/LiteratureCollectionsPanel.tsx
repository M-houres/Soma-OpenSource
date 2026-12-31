import type { LiteratureCollectionView } from '@aipoch/literature-library/contracts'
import { FolderOpen, GalleryVerticalEnd, Plus, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { SmartCollectionIcon } from '@/components/app-icons/custom-glyphs'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

import type { LibrarySection } from './literature-library-sections'
import { LiteratureLibraryCount } from './LiteratureLibraryCount'
import { LiteratureSidebarGroup } from './LiteratureSidebarGroups'

const navButtonClassName =
  'relative flex h-9 w-full items-center gap-2 rounded-lg px-3 text-sm hover:bg-bg-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring active:bg-bg-300 disabled:cursor-not-allowed disabled:opacity-50'

export type LiteratureCollectionsNavigation = Readonly<{
  section: LibrarySection
  collectionId?: string
  projectId?: string
  citationStylesOpen: boolean
  journalsOpen: boolean
  duplicatesOpen: boolean
  selectLibrary: (collectionId?: string) => void
  selectProject: (projectId: string) => void
}>

// Projects and collections live in a collapsible right panel so the global navigation can keep
// the left edge and the reference list keeps the full width of the content area.
export const LiteratureCollectionsPanel = ({
  open,
  onClose,
  navigation,
  libraryCountRevision,
  projectItemCounts,
  activeProjects,
  displayCollections,
  libraryEntryRef,
  openCreateCollection
}: {
  open: boolean
  onClose: () => void
  navigation: LiteratureCollectionsNavigation
  libraryCountRevision: number
  projectItemCounts: Record<string, number>
  activeProjects: Array<{ id: string; name: string }>
  displayCollections: LiteratureCollectionView[]
  libraryEntryRef: React.RefObject<HTMLButtonElement | null>
  openCreateCollection: () => void
}): React.JSX.Element | null => {
  const { t } = useTranslation()
  const {
    section,
    collectionId,
    projectId,
    citationStylesOpen,
    journalsOpen,
    duplicatesOpen,
    selectLibrary,
    selectProject
  } = navigation

  if (!open) return null

  return (
    <div
      data-testid="literature-collections-panel"
      className="flex w-64 shrink-0 flex-col border-l border-border-300/60 bg-bg-000"
    >
      <div className="flex h-12 shrink-0 items-center justify-between gap-2 border-b border-border-300/70 px-3">
        <span className="text-sm font-medium text-text-000">{t('Projects and collections')}</span>
        <button
          type="button"
          aria-label={t('Hide projects and collections')}
          onClick={onClose}
          className="grid size-7 place-items-center rounded-md text-muted-foreground hover:bg-bg-300 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <X className="size-4" aria-hidden="true" />
        </button>
      </div>
      <nav
        aria-label={t('Literature library')}
        className="scrollbar-auto-hide min-h-0 flex-1 overflow-y-auto px-3 py-3"
      >
        <button
          ref={libraryEntryRef}
          type="button"
          className={cn(
            navButtonClassName,
            section === 'library' &&
              !collectionId &&
              !projectId &&
              !citationStylesOpen &&
              !journalsOpen &&
              !duplicatesOpen &&
              'bg-bg-300 font-medium'
          )}
          aria-label={t('All references')}
          aria-current={
            section === 'library' &&
            !collectionId &&
            !projectId &&
            !citationStylesOpen &&
            !journalsOpen &&
            !duplicatesOpen
              ? 'page'
              : undefined
          }
          onClick={() => selectLibrary()}
        >
          <FolderOpen className="size-4" aria-hidden="true" />
          <span>{t('All references')}</span>
          <LiteratureLibraryCount revision={libraryCountRevision} hidden={false} />
        </button>
        <div
          role="separator"
          aria-orientation="horizontal"
          className="my-3 h-px bg-border-300/80"
        />
        <LiteratureSidebarGroup
          collapsed={false}
          entries={activeProjects}
          groupId="literature-panel-projects"
          label={t('Projects')}
          navButtonClassName={navButtonClassName}
          selectedId={duplicatesOpen ? undefined : projectId}
          showAllLabel={t('Show all projects')}
          showAllText={t('Show all')}
          showFewerLabel={t('Show fewer projects')}
          showLessText={t('Show less')}
          renderEntry={(project) => (
            <button
              key={project.id}
              type="button"
              className={cn(
                navButtonClassName,
                !citationStylesOpen &&
                  !journalsOpen &&
                  !duplicatesOpen &&
                  projectId === project.id &&
                  'bg-bg-300 font-medium'
              )}
              aria-current={
                !citationStylesOpen &&
                !journalsOpen &&
                !duplicatesOpen &&
                section === 'library' &&
                projectId === project.id
                  ? 'page'
                  : undefined
              }
              aria-label={project.name}
              onClick={() => selectProject(project.id)}
            >
              <span className="grid size-4 shrink-0 place-items-center" aria-hidden="true">
                <GalleryVerticalEnd className="size-4" />
              </span>
              <span className="min-w-0 flex-1 truncate text-left">{project.name}</span>
              <span className="text-xs tabular-nums text-muted-foreground">
                {projectItemCounts[project.id] ?? 0}
              </span>
            </button>
          )}
        />
        <div
          role="separator"
          aria-orientation="horizontal"
          className="my-3 h-px bg-border-300/80"
        />
        <LiteratureSidebarGroup
          collapsed={false}
          entries={displayCollections}
          groupId="literature-panel-collections"
          label={t('Collections')}
          action={
            <Button
              type="button"
              variant="ghost"
              size="icon-lg"
              className="text-muted-foreground transition-none hover:bg-bg-300 hover:text-foreground"
              aria-label={t('New collection')}
              onClick={openCreateCollection}
            >
              <Plus className="size-4" aria-hidden="true" />
            </Button>
          }
          navButtonClassName={navButtonClassName}
          selectedId={duplicatesOpen ? undefined : collectionId}
          showAllLabel={t('Show all collections')}
          showAllText={t('Show all')}
          showFewerLabel={t('Show fewer collections')}
          showLessText={t('Show less')}
          renderEntry={(collection) => (
            <button
              key={collection.id}
              type="button"
              className={cn(
                navButtonClassName,
                !duplicatesOpen && collectionId === collection.id && 'bg-bg-300 font-medium'
              )}
              aria-current={
                !citationStylesOpen &&
                !journalsOpen &&
                !duplicatesOpen &&
                section === 'library' &&
                collectionId === collection.id
                  ? 'page'
                  : undefined
              }
              aria-label={collection.name}
              onClick={() => selectLibrary(collection.id)}
            >
              <span className="grid size-4 shrink-0 place-items-center" aria-hidden="true">
                {collection.smart ? (
                  <SmartCollectionIcon className="size-4 text-primary" aria-hidden="true" />
                ) : (
                  <FolderOpen className="size-4" />
                )}
              </span>
              <span className="min-w-0 flex-1 truncate text-left">{collection.name}</span>
              <span className="text-xs tabular-nums text-muted-foreground">
                {collection.itemCount}
              </span>
            </button>
          )}
        />
      </nav>
    </div>
  )
}
