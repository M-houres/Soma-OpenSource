import { inlineNoticeClassName } from '@/components/ui/notice-chrome'
import { InlineNotice } from '@/components/ui/inline-notice'
import { ErrorNotice } from '@/components/error-notice'
import { TooltipProvider } from '@/components/ui/tooltip'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ArrowLeft, CheckCircle2, ChevronDown, Loader2, ScrollText } from 'lucide-react'

import { Button } from '@/components/ui/button'
import {
  specialistDiagnosticCopy,
  specialistInstallFailureCopy,
  type SpecialistInstallFailureCode
} from '@/lib/specialist-diagnostics'
import { useSettingsStore } from '@/stores/settings-store'
import { useSpecialistStore } from '@/stores/specialist-store'
import { useMarketplaceStore } from '@/stores/marketplace-store'
import {
  somaSpecialistName,
  somaSpecialistSummary
} from '@/pages/soma/soma-specialist-presentation'
import { somaSpecialistDetail } from '@/pages/soma/soma-specialist-detail'
import {
  presentSomaSkillIdDescription,
  presentSomaSkillIdName
} from '@/pages/soma/resource-catalog'
import {
  SOMA_DETAIL_ACTION_ROW_CLASS,
  SOMA_DETAIL_BACK_BUTTON_CLASS,
  SOMA_DETAIL_BODY_TEXT_CLASS,
  SOMA_DETAIL_COLUMN_CLASS,
  SOMA_DETAIL_HEADER_CLASS,
  SOMA_DETAIL_META_CLASS,
  SOMA_DETAIL_SECTION_TITLE_CLASS,
  SOMA_DETAIL_SUMMARY_CLASS,
  SOMA_DETAIL_TITLE_CLASS
} from '@/pages/soma/soma-detail-layout'
import type {
  MarketplaceDownloadProgress,
  MarketplaceInstallPreview,
  MarketplaceSpecialistRelease
} from '../../../../shared/specialist-marketplace'
import { ConnectorsNavIcon } from './connector-icons'
import { SpecialistSkillConflictChoices } from './SpecialistSkillConflictChoices'
import { SpecialistAvatar } from './specialist-avatar'
import { SpecialistRuntimeFacts } from './SpecialistRuntimeFacts'
import {
  skillConflictResolutionList,
  specialistSkillConflicts,
  type SkillConflictResolutionMap
} from './specialist-skill-conflicts'

import type { SpecialistMarketplaceView, SpecialistsView } from '../../lib/settings-navigation'

type SpecialistReleaseView = Extract<SpecialistMarketplaceView, { kind: 'marketplace-release' }>

type Props = {
  view: SpecialistReleaseView
  onNavigate: (view: SpecialistsView) => void
  // The standalone Specialist library has no Settings breadcrumb, so the release view needs its
  // own Back control. Inside Settings the breadcrumb already owns that navigation.
  appearance?: 'settings' | 'library'
}

const MarketplaceBackButton = ({
  label,
  onClick
}: {
  label: string
  onClick: () => void
}): React.JSX.Element => (
  <Button
    type="button"
    variant="ghost"
    size="sm"
    className={SOMA_DETAIL_BACK_BUTTON_CLASS}
    data-testid="specialist-marketplace-back"
    onClick={onClick}
  >
    <ArrowLeft data-icon="inline-start" aria-hidden="true" />
    {label}
  </Button>
)

const formatBytes = (value: number): string => {
  if (value >= 1024 * 1024) return `${(value / (1024 * 1024)).toFixed(1)} MB`
  if (value >= 1024) return `${(value / 1024).toFixed(1)} KB`
  return `${value} B`
}

type SpecialistReleaseStatus = 'available' | 'installed' | 'update-available' | 'setup-incomplete'

const MarketplaceError = ({
  message,
  retry,
  action
}: {
  message: string
  retry?: () => void
  action?: { label: string; onClick: () => void }
}): React.JSX.Element => {
  const { t } = useTranslation()
  return (
    <ErrorNotice
      role="alert"
      description={message}
      primaryButton={retry ? { label: t('Retry'), onClick: retry } : undefined}
      secondaryButton={action}
    />
  )
}

const MarketplaceLoading = ({ label }: { label: string }): React.JSX.Element => (
  <div
    role="status"
    aria-live="polite"
    className="flex min-h-32 items-center justify-center gap-2 text-sm text-muted-foreground"
  >
    <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
    <span>{label}</span>
  </div>
)

const SpecialistMarketplace = ({
  view,
  onNavigate,
  appearance = 'library'
}: Props): React.JSX.Element => {
  const { t } = useTranslation()
  const canInstallSpecialist =
    typeof window.api.specialist?.prepareMarketplaceInstall === 'function'
  const [release, setRelease] = useState<MarketplaceSpecialistRelease>()
  const [releaseLoading, setReleaseLoading] = useState(true)
  const [releaseError, setReleaseError] = useState<string>()
  const [releaseLoadAttempt, setReleaseLoadAttempt] = useState(0)
  const [releaseRetrying, setReleaseRetrying] = useState(false)
  const [selectedSkillIds, setSelectedSkillIds] = useState<Set<string>>(new Set())
  const [selectedConnectorIds, setSelectedConnectorIds] = useState<Set<string>>(new Set())
  const [skillsExpanded, setSkillsExpanded] = useState(false)
  const [connectorsExpanded, setConnectorsExpanded] = useState(false)
  const [installBusy, setInstallBusy] = useState(false)
  const [installPreview, setInstallPreview] = useState<MarketplaceInstallPreview>()
  const [installError, setInstallError] = useState<string>()
  const [installErrorCode, setInstallErrorCode] = useState<SpecialistInstallFailureCode>()
  const [downloadProgress, setDownloadProgress] = useState<MarketplaceDownloadProgress>()
  const [skillConflictResolutions, setSkillConflictResolutions] =
    useState<SkillConflictResolutionMap>({})
  const specialistDetail = release ? somaSpecialistDetail(release.specialistId) : undefined
  const installCandidateTokenRef = useRef<string | undefined>(undefined)
  const installedSpecialists = useSpecialistStore((state) => state.items)
  const refreshMarketplace = useMarketplaceStore((state) => state.refresh)
  const viewKey = `${view.kind}:${view.sourceId}:${view.id}:${view.version}`
  const viewKeyRef = useRef<string | undefined>(viewKey)

  useEffect(() => {
    viewKeyRef.current = viewKey
    return () => {
      viewKeyRef.current = undefined
    }
  }, [viewKey])

  const cancelCandidate = useCallback((candidateToken: string | undefined): void => {
    if (!candidateToken) return
    void window.api.specialist.cancelMarketplaceCandidate({ candidateToken }).catch(() => undefined)
  }, [])

  useEffect(
    () => () => {
      cancelCandidate(installCandidateTokenRef.current)
      installCandidateTokenRef.current = undefined
    },
    [cancelCandidate, viewKey]
  )

  useEffect(() => {
    if (typeof window.api?.specialist?.onMarketplaceDownloadProgress !== 'function') return
    return window.api.specialist.onMarketplaceDownloadProgress((progress) => {
      if (
        progress.sourceId === view.sourceId &&
        progress.specialistId === view.id &&
        progress.version === view.version
      ) {
        setDownloadProgress(progress)
      }
    })
  }, [view])

  useEffect(() => {
    let active = true
    void Promise.resolve().then(async () => {
      if (!active) return
      setRelease(undefined)
      setReleaseError(undefined)
      setReleaseLoading(true)
      setSkillsExpanded(false)
      setConnectorsExpanded(false)
      setInstallPreview(undefined)
      setInstallError(undefined)
      setInstallErrorCode(undefined)
      setDownloadProgress(undefined)
      setSkillConflictResolutions({})
      try {
        const value = await window.api.specialist.getMarketplaceRelease({
          sourceId: view.sourceId,
          specialistId: view.id,
          version: view.version
        })
        if (!active) return
        setRelease(value)
        setSelectedSkillIds(new Set(value.defaultSkillIds))
        setSelectedConnectorIds(
          new Set([
            ...value.defaultConnectorIds,
            ...value.connectors
              .filter((connector) => connector.required)
              .map((connector) => connector.id)
          ])
        )
      } catch {
        if (active) setReleaseError(t('Could not load this Specialist release.'))
      } finally {
        if (active) setReleaseLoading(false)
      }
    })
    return () => {
      active = false
    }
  }, [releaseLoadAttempt, t, view])

  const invalidateInstallPreview = (): void => {
    cancelCandidate(installCandidateTokenRef.current)
    installCandidateTokenRef.current = undefined
    setInstallPreview(undefined)
    setDownloadProgress(undefined)
    setSkillConflictResolutions({})
    setInstallError(undefined)
    setInstallErrorCode(undefined)
  }

  const install = async (): Promise<void> => {
    if (!release) return
    const startedViewKey = viewKey
    setInstallBusy(true)
    setInstallError(undefined)
    setInstallErrorCode(undefined)
    if (!installPreview) setDownloadProgress(undefined)
    try {
      const preview =
        installPreview ??
        (await window.api.specialist.prepareMarketplaceInstall({
          sourceId: view.sourceId,
          specialistId: view.id,
          version: view.version,
          selectedSkillIds: [...selectedSkillIds],
          selectedConnectorIds: [...selectedConnectorIds]
        }))
      const preparedNow = !installPreview
      if (preparedNow) {
        installCandidateTokenRef.current = preview.package.candidateToken
        if (viewKeyRef.current !== startedViewKey) {
          cancelCandidate(preview.package.candidateToken)
          installCandidateTokenRef.current = undefined
          return
        }
        setInstallPreview(preview)
        setDownloadProgress(undefined)
        setSkillConflictResolutions({})
      }
      const conflicts = specialistSkillConflicts(preview.package.summary?.skills)
      if (!preview.package.installable && conflicts.length === 0) {
        setInstallError(t('The downloaded package has blocking validation errors.'))
        return
      }
      if (
        preparedNow &&
        (conflicts.length > 0 || preview.package.overwrite?.modifiedSinceImport === true)
      ) {
        return
      }
      if (conflicts.some((skill) => skillConflictResolutions[skill.id] === undefined)) return
      const result = await window.api.specialist.installMarketplace({
        candidateToken: preview.package.candidateToken,
        ...(preview.package.overwrite ? { confirmOverwrite: true } : {}),
        skillConflictResolutions: skillConflictResolutionList(conflicts, skillConflictResolutions)
      })
      if (result.status !== 'installed') {
        cancelCandidate(preview.package.candidateToken)
        installCandidateTokenRef.current = undefined
        setInstallPreview(undefined)
        setDownloadProgress(undefined)
        setSkillConflictResolutions({})
        setInstallErrorCode(result.code)
        setInstallError(t(specialistInstallFailureCopy(result.code).body))
        return
      }
      installCandidateTokenRef.current = undefined
      await Promise.allSettled([
        useSpecialistStore.getState().load(),
        // Installing a Specialist can add or reuse its bundled Skills. Force a catalog reload:
        // the non-forced path returns immediately once Main has ever loaded Skills, which leaves
        // the library showing those Skills as uninstalled until the next app launch.
        useSettingsStore.getState().loadSkills(true)
      ])
      if (result.provenanceLinked === false) {
        setInstallPreview(undefined)
        setDownloadProgress(undefined)
        setSkillConflictResolutions({})
        setInstallError(
          t(
            'This Specialist was installed, but Soma Cloud status is still being recovered. Return to Soma Cloud or restart the app to finish recovery.'
          )
        )
        setInstallErrorCode(undefined)
        return
      }
      onNavigate({ kind: 'list' })
    } catch {
      setDownloadProgress(undefined)
      setInstallErrorCode(undefined)
      setInstallError(t('Could not install this Specialist.'))
    } finally {
      setInstallBusy(false)
    }
  }

  const marketplaceSkillConflicts = specialistSkillConflicts(
    installPreview?.package.summary?.skills
  )
  const marketplaceConflictsResolved = marketplaceSkillConflicts.every(
    (skill) => skillConflictResolutions[skill.id] !== undefined
  )
  const marketplacePreviewBlocked =
    installPreview?.package.diagnostics.some((item) => item.severity === 'error') ?? false
  const installedRelease = installedSpecialists.find((specialist) => specialist.id === view.id)
  const releaseStatus: SpecialistReleaseStatus = !view.installedVersion
    ? 'available'
    : installedRelease?.kind !== 'reviewer' && installedRelease?.setupPending
      ? 'setup-incomplete'
      : view.updateAvailable
        ? 'update-available'
        : 'installed'
  const installNeedsAttention =
    installPreview !== undefined &&
    (marketplacePreviewBlocked ||
      marketplaceSkillConflicts.length > 0 ||
      installPreview.package.overwrite?.modifiedSinceImport === true)
  const backLabel = t('Back to specialists')
  const goBack = (): void => onNavigate({ kind: 'list' })
  const retryRelease = async (): Promise<void> => {
    if (releaseRetrying) return
    setReleaseRetrying(true)
    try {
      await refreshMarketplace({ forceRefresh: true })
      const refreshed = useMarketplaceStore
        .getState()
        .snapshot?.specialists.find(
          (specialist) => specialist.id === view.id && specialist.sourceId === view.sourceId
        )
      if (refreshed && refreshed.version !== view.version) {
        onNavigate({
          ...view,
          version: refreshed.version,
          sourceName: refreshed.sourceName,
          sourceTrust: refreshed.sourceTrust,
          installedVersion: refreshed.installedVersion,
          updateAvailable: refreshed.updateAvailable
        })
        return
      }
      setReleaseLoadAttempt((attempt) => attempt + 1)
    } finally {
      setReleaseRetrying(false)
    }
  }
  return (
    <TooltipProvider delayDuration={200}>
      <div className={appearance === 'library' ? 'pb-5' : 'p-5'}>
        <div className={SOMA_DETAIL_COLUMN_CLASS}>
          {appearance === 'library' ? (
            <div className="flex min-h-8 min-w-0 items-center">
              <MarketplaceBackButton label={backLabel} onClick={goBack} />
            </div>
          ) : null}
          {releaseLoading ? <MarketplaceLoading label={t('Loading…')} /> : null}
          {releaseError ? (
            <div>
              <MarketplaceError
                message={releaseError}
                retry={() => void retryRelease()}
                action={{ label: backLabel, onClick: goBack }}
              />
            </div>
          ) : null}
          {release ? (
            <>
              <header
                className={
                  appearance === 'library'
                    ? SOMA_DETAIL_HEADER_CLASS
                    : 'border-b border-border-300/50 pb-6'
                }
              >
                <SpecialistAvatar id={release.specialistId} size="lg" />
                <div className="mt-5 min-w-0">
                  <div className={SOMA_DETAIL_META_CLASS}>
                    <span>{t('Research specialists')}</span>
                    <span aria-hidden="true" className="text-text-000/20">
                      ·
                    </span>
                    <span>v{release.version}</span>
                    <span aria-hidden="true" className="text-text-000/20">
                      ·
                    </span>
                    <span>
                      {t('Download size')} · {formatBytes(release.compressedBytes)}
                    </span>
                    {releaseStatus === 'installed' ? (
                      <>
                        <span aria-hidden="true" className="text-text-000/20">
                          ·
                        </span>
                        <span>{t('Installed', { context: 'specialists' })}</span>
                      </>
                    ) : null}
                    {releaseStatus === 'update-available' ? (
                      <>
                        <span aria-hidden="true" className="text-text-000/20">
                          ·
                        </span>
                        <span className="text-primary/80">{t('Update available')}</span>
                      </>
                    ) : null}
                  </div>
                  <h2 className={SOMA_DETAIL_TITLE_CLASS}>
                    {somaSpecialistName(release.specialistId, release.displayName)}
                  </h2>
                  <p className={SOMA_DETAIL_SUMMARY_CLASS}>
                    {somaSpecialistSummary(release.specialistId, release.summary)}
                  </p>
                </div>

                <div className={SOMA_DETAIL_ACTION_ROW_CLASS}>
                  <Button
                    type="button"
                    size="sm"
                    variant={
                      releaseStatus === 'installed' || releaseStatus === 'setup-incomplete'
                        ? 'outline'
                        : 'default'
                    }
                    disabled={
                      installBusy ||
                      marketplacePreviewBlocked ||
                      !canInstallSpecialist ||
                      (marketplaceSkillConflicts.length > 0 && !marketplaceConflictsResolved)
                    }
                    onClick={() => {
                      if (releaseStatus === 'installed' || releaseStatus === 'setup-incomplete') {
                        onNavigate({
                          kind: 'edit',
                          id: release.specialistId,
                          returnTo: 'list'
                        })
                        return
                      }
                      void install()
                    }}
                    aria-busy={Boolean(installBusy)}
                  >
                    <span key={String(installBusy)} className="button-feedback">
                      {installBusy ? <Loader2 className="animate-spin" aria-hidden="true" /> : null}
                      {installBusy
                        ? t('Installing…')
                        : releaseStatus === 'installed'
                          ? t('Manage')
                          : releaseStatus === 'setup-incomplete'
                            ? t('Finish setup')
                            : installNeedsAttention
                              ? installPreview?.package.overwrite?.modifiedSinceImport
                                ? t('Replace local changes')
                                : t('Continue installation')
                              : releaseStatus === 'update-available'
                                ? t('Update Specialist')
                                : t('Install Specialist')}
                    </span>
                  </Button>
                </div>
              </header>

              <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-1 border-y border-border-300/50 py-4 text-[12.5px] text-text-000/55">
                <span>
                  {t('Skills')} · {release.skills.length}
                </span>
                <span>
                  {t('Connectors')} · {release.connectors.length}
                </span>
                <span>
                  {t('Files')} · {release.fileCount}
                </span>
              </div>

              <div>
                <section className="border-b border-border/60 py-5">
                  <h2 className={SOMA_DETAIL_SECTION_TITLE_CLASS}>{t('Suitable questions')}</h2>
                  {specialistDetail?.suitableFor.length ? (
                    <ul className="mt-4 grid max-w-[680px] gap-2">
                      {specialistDetail.suitableFor.map((item) => (
                        <li
                          key={item}
                          className="flex gap-2 text-[13.5px] leading-[22px] text-text-000/75"
                        >
                          <CheckCircle2
                            className="mt-1 size-3.5 shrink-0 text-primary"
                            aria-hidden="true"
                          />
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="mt-4 max-w-[680px] text-[13.5px] leading-[24px] text-text-000/68">
                      {somaSpecialistSummary(release.specialistId, release.summary)}
                    </p>
                  )}
                </section>
                <section className="border-b border-border/60 py-5">
                  <h2 className={SOMA_DETAIL_SECTION_TITLE_CLASS}>{t('How it works')}</h2>
                  <p className={SOMA_DETAIL_BODY_TEXT_CLASS}>
                    {t(
                      'It first clarifies the study question and data constraints, then calls the Skills and data connectors bound to this Specialist. Data sources, analysis steps, and conclusions stay in the conversation so you can review and change the scope before sending.'
                    )}
                  </p>
                </section>
              </div>

              {specialistDetail?.examples.length ? (
                <section className="border-b border-border/60 py-5">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                    <h2 className={SOMA_DETAIL_SECTION_TITLE_CLASS}>{t('Example questions')}</h2>
                    <p className="max-w-[38ch] text-right text-xs leading-5 text-text-000/45">
                      {t('Install this Specialist, then use an example to start a study.')}
                    </p>
                  </div>
                  <div className="mt-4 grid gap-2 sm:grid-cols-2">
                    {specialistDetail.examples.map((example) => (
                      <div
                        key={example}
                        className="rounded-lg border border-border-300/60 px-3 py-2 text-[12.5px] leading-5 text-text-000/80"
                      >
                        {example}
                      </div>
                    ))}
                  </div>
                </section>
              ) : null}

              <SpecialistRuntimeFacts />

              {installBusy && !installPreview ? (
                <div className="mt-4 space-y-1.5" role="status" aria-live="polite">
                  <div className="flex items-center justify-between gap-3 text-xs text-muted-foreground">
                    <span>{t('Downloading and verifying…')}</span>
                    {downloadProgress ? (
                      <span className="tabular-nums">
                        {formatBytes(downloadProgress.transferred)} /{' '}
                        {formatBytes(downloadProgress.total)} · {downloadProgress.percent}%
                      </span>
                    ) : null}
                  </div>
                  <div
                    role="progressbar"
                    aria-label={t('Download progress')}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={downloadProgress?.percent}
                    data-indeterminate={downloadProgress ? undefined : 'true'}
                    className="h-1.5 w-full overflow-hidden rounded-full bg-muted"
                  >
                    <div
                      className={
                        downloadProgress
                          ? 'h-full rounded-full bg-primary transition-[width] duration-300 motion-reduce:transition-none'
                          : 'install-progress-indeterminate h-full w-1/3 rounded-full bg-primary motion-reduce:animate-none'
                      }
                      style={
                        downloadProgress ? { width: `${downloadProgress.percent}%` } : undefined
                      }
                    />
                  </div>
                </div>
              ) : null}

              <div className="mt-5 space-y-3">
                <section className="overflow-hidden rounded-xl border border-border bg-background">
                  <button
                    type="button"
                    aria-expanded={skillsExpanded}
                    onClick={() => setSkillsExpanded((expanded) => !expanded)}
                    className="flex w-full items-center gap-3 p-4 text-left hover:bg-muted/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                  >
                    <ScrollText
                      className="size-5 shrink-0 text-muted-foreground"
                      aria-hidden="true"
                    />
                    <div className="min-w-0 flex-1">
                      <h3 className="text-sm font-semibold text-foreground">{t('Skills')}</h3>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {t('{{selected}} of {{total}} included', {
                          selected: selectedSkillIds.size,
                          total: release.skills.length
                        })}
                      </p>
                    </div>
                    <ChevronDown
                      className={`size-4 text-muted-foreground transition-transform motion-reduce:transition-none ${skillsExpanded ? 'rotate-180' : ''}`}
                      aria-hidden="true"
                    />
                  </button>
                  {skillsExpanded ? (
                    <ul className="max-h-80 divide-y divide-border overflow-y-auto border-t border-border px-4">
                      {release.skills.map((skill) => (
                        <li key={skill.id} className="flex items-start gap-3 py-3">
                          <input
                            type="checkbox"
                            checked={selectedSkillIds.has(skill.id)}
                            disabled={installBusy}
                            aria-label={t('Select {{name}}', {
                              name: presentSomaSkillIdName(skill.id)
                            })}
                            className="mt-1 size-4 accent-primary disabled:cursor-not-allowed disabled:opacity-50"
                            onChange={(event) => {
                              invalidateInstallPreview()
                              setSelectedSkillIds((current) => {
                                const next = new Set(current)
                                if (event.target.checked) next.add(skill.id)
                                else next.delete(skill.id)
                                return next
                              })
                            }}
                          />
                          <div className="min-w-0">
                            <p className="text-sm text-foreground">
                              {presentSomaSkillIdName(skill.id)}
                            </p>
                            <p className="mt-0.5 text-xs text-muted-foreground">
                              {presentSomaSkillIdDescription(skill.id, skill.description)}
                            </p>
                          </div>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </section>

                <section className="overflow-hidden rounded-xl border border-border bg-background">
                  <button
                    type="button"
                    aria-expanded={connectorsExpanded}
                    onClick={() => setConnectorsExpanded((expanded) => !expanded)}
                    className="flex w-full items-center gap-3 p-4 text-left hover:bg-muted/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                  >
                    <ConnectorsNavIcon className="size-5 shrink-0 text-muted-foreground" />
                    <div className="min-w-0 flex-1">
                      <h3 className="text-sm font-semibold text-foreground">{t('Connectors')}</h3>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {t('{{selected}} of {{total}} included', {
                          selected: selectedConnectorIds.size,
                          total: release.connectors.length
                        })}
                      </p>
                    </div>
                    <ChevronDown
                      className={`size-4 text-muted-foreground transition-transform motion-reduce:transition-none ${connectorsExpanded ? 'rotate-180' : ''}`}
                      aria-hidden="true"
                    />
                  </button>
                  {connectorsExpanded ? (
                    release.connectors.length ? (
                      <ul className="divide-y divide-border border-t border-border px-4">
                        {release.connectors.map((connector) => (
                          <li key={connector.id} className="flex items-center gap-3 py-3">
                            <input
                              type="checkbox"
                              checked={selectedConnectorIds.has(connector.id)}
                              disabled={connector.required || installBusy}
                              aria-label={t('Select {{name}}', { name: connector.id })}
                              className="size-4 accent-primary disabled:cursor-not-allowed disabled:opacity-50"
                              onChange={(event) => {
                                invalidateInstallPreview()
                                setSelectedConnectorIds((current) => {
                                  const next = new Set(current)
                                  if (event.target.checked) next.add(connector.id)
                                  else next.delete(connector.id)
                                  return next
                                })
                              }}
                            />
                            <span className="text-sm text-foreground">{connector.id}</span>
                            {connector.required ? (
                              <span className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">
                                {t('Required')}
                              </span>
                            ) : null}
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="border-t border-border p-4 text-xs text-muted-foreground">
                        {t('No Connectors included.')}
                      </p>
                    )
                  ) : null}
                </section>
              </div>

              {installNeedsAttention ? (
                <div className={`${inlineNoticeClassName} mt-4 block`}>
                  {!marketplacePreviewBlocked ? (
                    <div className="flex gap-2 text-xs text-foreground">
                      <CheckCircle2
                        className="mt-0.5 size-3.5 shrink-0 text-primary"
                        aria-hidden="true"
                      />
                      <div>
                        <strong className="block">{t('Package verified')}</strong>
                        <span className="text-muted-foreground">
                          {t('Resolve the items below to continue installation.')}
                        </span>
                      </div>
                    </div>
                  ) : null}
                  {installPreview?.package.overwrite?.modifiedSinceImport ? (
                    <div className="mt-3 text-xs">
                      <p className="font-medium text-foreground">
                        {t('Update from v{{current}} to v{{incoming}}', {
                          current: installPreview.package.overwrite.currentVersion,
                          incoming: installPreview.package.overwrite.incomingVersion
                        })}
                      </p>
                      <p className="mt-1 text-status-warning-foreground dark:text-status-warning-dark-foreground">
                        {t(
                          'Local changes to this Specialist will be replaced by the Soma Cloud version.'
                        )}
                      </p>
                    </div>
                  ) : null}
                  <div className="mt-3">
                    <SpecialistSkillConflictChoices
                      conflicts={marketplaceSkillConflicts}
                      resolutions={skillConflictResolutions}
                      onChange={(skillId, resolution) =>
                        setSkillConflictResolutions((current) => ({
                          ...current,
                          [skillId]: resolution
                        }))
                      }
                    />
                  </div>
                  {marketplacePreviewBlocked ? (
                    <InlineNotice level="error" role="alert" className="mt-3">
                      <ul className="space-y-2">
                        {installPreview?.package.diagnostics
                          .filter((item) => item.severity === 'error')
                          .map((item) => {
                            const copy = specialistDiagnosticCopy(item)
                            return (
                              <li key={`${item.code}-${item.path ?? ''}`}>
                                <span className="font-medium">{t(copy.title)}</span>
                                <span className="block text-muted-foreground">{t(copy.body)}</span>
                                {item.path ? (
                                  <span className="block font-mono text-xs text-muted-foreground">
                                    {item.path}
                                  </span>
                                ) : null}
                              </li>
                            )
                          })}
                      </ul>
                    </InlineNotice>
                  ) : null}
                </div>
              ) : null}

              {installError ? (
                <div className="mt-4">
                  <MarketplaceError
                    message={installError}
                    action={
                      installErrorCode &&
                      specialistInstallFailureCopy(installErrorCode).previewAgain
                        ? { label: t('Preview again'), onClick: () => void install() }
                        : installErrorCode &&
                            specialistInstallFailureCopy(installErrorCode).revealStorage
                          ? {
                              label: t('Open data folder'),
                              onClick: () => void window.api.storage.revealAppStorage()
                            }
                          : undefined
                    }
                  />
                </div>
              ) : null}
            </>
          ) : null}
        </div>
      </div>
    </TooltipProvider>
  )
}

export { SpecialistMarketplace }
