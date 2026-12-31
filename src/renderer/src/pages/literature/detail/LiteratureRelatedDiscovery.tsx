import { ExternalTextLink } from '@/components/ExternalTextLink'
import { Button } from '@/components/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import { InlineNotice } from '@/components/ui/inline-notice'
import {
  literatureRelatedResultSchema,
  type LiteratureRelatedRecord,
  type LiteratureRelatedResult
} from '@aipoch/literature-discovery/contracts'
import type { LiteratureItemView } from '@aipoch/literature-library/contracts'
import { ArrowLeft, BookOpen, ChevronRight, LoaderCircle, Plus, RefreshCw } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  creatorLabel,
  getExternalLiteratureUrl,
  publicationSummary
} from '../literature-item-display'

type Direction = 'references' | 'citations'
type Provider = 'auto' | 'europe-pmc' | 'opencitations'
type OpenCitationsMode = 'skg-if' | 'index'
type RelatedIssue = NonNullable<LiteratureRelatedResult['issue']>
type Center = Readonly<{ paperId: string; title: string; token: string }>
type Receipt = 'staged' | 'in-library'

const providerForPaper = (paperId: string): 'europe-pmc' | 'opencitations' =>
  paperId.startsWith('europe-pmc:') ? 'europe-pmc' : 'opencitations'

const safeExternalUrl = (item: LiteratureRelatedRecord['item']): string | undefined => {
  const direct = getExternalLiteratureUrl(item.url)
  if (direct) return direct.toString()
  const doi = item.identifiers.find(({ scheme }) => scheme === 'doi')
  if (!doi) return undefined
  const url = getExternalLiteratureUrl(
    `https://doi.org/${doi.value.split('/').map(encodeURIComponent).join('/')}`
  )
  return url?.toString()
}

export function LiteratureRelatedDiscovery({
  item
}: {
  item: LiteratureItemView
}): React.JSX.Element {
  const { t } = useTranslation()
  const [direction, setDirection] = useState<Direction>('references')
  const [provider, setProvider] = useState<Provider>('auto')
  const [opencitationsMode, setOpenCitationsMode] = useState<OpenCitationsMode>('skg-if')
  const [results, setResults] = useState<Partial<Record<Direction, LiteratureRelatedResult>>>({})
  const [loading, setLoading] = useState<Direction>()
  const [issue, setIssue] = useState<{
    direction: Direction
    issue: RelatedIssue
  }>()
  const [center, setCenter] = useState<Center>()
  const [receipts, setReceipts] = useState<Record<string, Receipt>>({})
  const [savingPaperId, setSavingPaperId] = useState<string>()
  const activeRequest = useRef<
    | {
        requestId: string
        direction: Direction
        controller: AbortController
      }
    | undefined
  >(undefined)
  const current = results[direction]
  const visibleRecords = current?.records ?? []
  const hasMore = current?.nextOffset !== undefined

  const cancelActiveRequest = useCallback((clearLoading = true): void => {
    const active = activeRequest.current
    if (!active) return
    activeRequest.current = undefined
    active.controller.abort()
    if (clearLoading) setLoading(undefined)
    void window.api.literature.cancelRelated({ requestId: active.requestId }).catch(() => undefined)
  }, [])

  useEffect(() => () => cancelActiveRequest(false), [cancelActiveRequest])

  const runLookup = useCallback(
    async (
      targetDirection: Direction,
      options: {
        expand?: boolean
        refresh?: boolean
        centerOverride?: Center
      } = {}
    ): Promise<void> => {
      const activeCenter = options.centerOverride ?? center
      const existing = options.expand ? results[targetDirection] : undefined
      if (options.expand && !existing?.resolutionToken) return
      cancelActiveRequest()
      const requestId = crypto.randomUUID()
      const controller = new AbortController()
      activeRequest.current = { requestId, direction: targetDirection, controller }
      setLoading(targetDirection)
      setIssue(undefined)
      try {
        const request = {
          requestId,
          itemId: item.id,
          expectedMetadataRevision: item.metadataRevision,
          direction: targetDirection,
          offset: options.expand ? (existing?.nextOffset ?? 0) : 0,
          ...(provider === 'auto' ? {} : { provider }),
          ...(provider === 'opencitations' ? { opencitationsMode } : {}),
          ...(options.expand
            ? {
                resolutionToken: existing?.resolutionToken,
                ...(activeCenter ? { seedPaperId: activeCenter.paperId } : {})
              }
            : activeCenter
              ? {
                  resolutionToken: activeCenter.token,
                  seedPaperId: activeCenter.paperId
                }
              : options.refresh
                ? { refresh: true }
                : {})
        }
        const parsed = literatureRelatedResultSchema.safeParse(
          await window.api.literature.related(request)
        )
        if (activeRequest.current?.requestId !== requestId) return
        if (
          !parsed.success ||
          parsed.data.itemId !== item.id ||
          parsed.data.metadataRevision !== item.metadataRevision ||
          parsed.data.direction !== targetDirection
        ) {
          setIssue({
            direction: targetDirection,
            issue: 'response-invalid'
          })
          return
        }
        const response = parsed.data
        if (response.state === 'ready' && !response.seed) {
          setIssue({ direction: targetDirection, issue: 'response-invalid' })
          return
        }
        setResults((previous) => {
          if (!options.expand) return { ...previous, [targetDirection]: response }
          const prior = previous[targetDirection]
          if (!prior) return { ...previous, [targetDirection]: response }
          const records = new Map(prior.records.map((record) => [record.paperId, record]))
          for (const record of response.records) records.set(record.paperId, record)
          return {
            ...previous,
            [targetDirection]: {
              ...response,
              seed: prior.seed,
              resolutionToken: prior.resolutionToken ?? response.resolutionToken,
              records: [...records.values()]
            }
          }
        })
        if (response.issue) {
          setIssue({
            direction: targetDirection,
            issue: response.issue
          })
        }
      } catch {
        if (activeRequest.current?.requestId !== requestId) return
        setIssue({
          direction: targetDirection,
          issue: 'unavailable'
        })
      } finally {
        if (activeRequest.current?.requestId === requestId) {
          activeRequest.current = undefined
          setLoading(undefined)
        }
      }
    },
    [
      cancelActiveRequest,
      center,
      item.id,
      item.metadataRevision,
      opencitationsMode,
      provider,
      results
    ]
  )

  const issueMessage = (value: NonNullable<typeof issue>): string => {
    switch (value.issue) {
      case 'no-match':
        return t('No matching papers were found for this reference.')
      case 'reference-changed':
        return t('This reference changed. Reload its details before exploring again.')
      case 'expired':
        return t('This citation view expired. Start a new lookup.')
      case 'rate-limited':
        return t('The citation source is limiting requests. Try again later.')
      case 'authentication':
        return t('The citation source rejected its credentials.')
      case 'timeout':
        return t('The citation lookup timed out. Try again.')
      case 'source-limit':
        return t('This citation graph exceeds the supported source limit.')
      case 'response-invalid':
        return t('The citation source returned an invalid response.')
      default:
        return t('Citation discovery is temporarily unavailable.')
    }
  }

  const changeProvider = (next: Provider): void => {
    cancelActiveRequest()
    setProvider(next)
    setResults({})
    setCenter(undefined)
    setIssue(undefined)
  }

  const explore = (record: LiteratureRelatedRecord): void => {
    if (!current?.resolutionToken) return
    const nextCenter: Center = {
      paperId: record.paperId,
      title: record.item.title,
      token: current.resolutionToken
    }
    setCenter(nextCenter)
    setResults({})
    setIssue(undefined)
    void runLookup('references', { centerOverride: nextCenter })
  }

  const stage = async (record: LiteratureRelatedRecord): Promise<void> => {
    if (savingPaperId) return
    setSavingPaperId(record.paperId)
    try {
      const recordProvider = providerForPaper(record.paperId)
      const isExploredCenter = center?.paperId === record.paperId && Boolean(current?.seed?.paperId)
      const rawMetadata = {
        rootItemId: item.id,
        rootMetadataRevision: item.metadataRevision,
        ...(record.retrievedAt !== undefined ? { retrievedAt: record.retrievedAt } : {}),
        ...(recordProvider === 'opencitations' ? { lookupMode: opencitationsMode } : {}),
        ...(isExploredCenter
          ? {
              exploredPaperId: record.paperId,
              origin: 'exploration-center'
            }
          : {
              seedPaperId: center?.paperId ?? current?.seed?.paperId ?? record.paperId,
              directions: [direction]
            })
      }
      const receipt = await window.api.literature.transact({
        kind: 'stage-candidate',
        candidate: {
          item: record.item,
          source: {
            provider: recordProvider,
            externalId: record.paperId,
            ...(record.item.url ? { sourceUrl: record.item.url } : {}),
            rawMetadata
          },
          origin: { kind: 'manual-discovery' }
        }
      })
      setReceipts((previous) => ({
        ...previous,
        [record.paperId]: receipt.kind === 'item' ? 'in-library' : 'staged'
      }))
    } catch {
      setIssue({
        direction,
        issue: 'unavailable'
      })
    } finally {
      setSavingPaperId(undefined)
    }
  }

  const directionLabel = useMemo(
    () => ({
      references: t('References'),
      citations: t('Citing papers')
    }),
    [t]
  )

  return (
    <section className="space-y-4 py-6" aria-labelledby="citation-discovery-heading">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 id="citation-discovery-heading" className="font-medium">
            {t('Citation discovery')}
          </h3>
          <p className="mt-1 text-xs leading-5 text-muted-foreground">
            {t(
              'Look up references and citing papers from Europe PMC and OpenCitations. Results stay external until you stage them in the Library.'
            )}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <Select value={provider} onValueChange={(value) => changeProvider(value as Provider)}>
            <SelectTrigger className="h-8 w-36 text-xs" aria-label={t('Citation source')}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="auto">{t('Automatic')}</SelectItem>
              <SelectItem value="europe-pmc">{t('Europe PMC')}</SelectItem>
              <SelectItem value="opencitations">{t('OpenCitations')}</SelectItem>
            </SelectContent>
          </Select>
          {provider === 'opencitations' ? (
            <Select
              value={opencitationsMode}
              onValueChange={(value) => {
                cancelActiveRequest()
                setOpenCitationsMode(value as OpenCitationsMode)
                setResults({})
                setCenter(undefined)
                setIssue(undefined)
              }}
            >
              <SelectTrigger className="h-8 w-32 text-xs" aria-label={t('OpenCitations mode')}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="skg-if">{t('SKG-IF')}</SelectItem>
                <SelectItem value="index">{t('Index')}</SelectItem>
              </SelectContent>
            </Select>
          ) : null}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div
          role="tablist"
          aria-label={t('Citation direction')}
          className="inline-flex rounded-lg border border-border bg-muted/30 p-0.5"
        >
          {(['references', 'citations'] as const).map((candidate) => (
            <button
              key={candidate}
              type="button"
              role="tab"
              aria-selected={direction === candidate}
              onClick={() => setDirection(candidate)}
              className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                direction === candidate
                  ? 'bg-background text-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {directionLabel[candidate]}
            </button>
          ))}
        </div>
        {center ? (
          <div className="flex min-w-0 flex-1 items-center gap-2 rounded-lg border border-border bg-muted/20 px-2.5 py-1.5">
            <BookOpen className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
            <span className="min-w-0 flex-1 truncate text-xs" title={center.title}>
              {center.title}
            </span>
            <Button
              type="button"
              variant="ghost"
              size="xs"
              onClick={() => {
                cancelActiveRequest()
                setCenter(undefined)
                setResults({})
                setIssue(undefined)
              }}
            >
              <ArrowLeft className="size-3" aria-hidden="true" />
              {t('Back to source')}
            </Button>
          </div>
        ) : null}
      </div>

      {issue?.direction === direction ? (
        <InlineNotice role="alert" level="warning">
          {issueMessage(issue)}
        </InlineNotice>
      ) : null}

      {loading === direction && visibleRecords.length === 0 ? (
        <div role="status" className="flex items-center gap-2 py-4 text-sm text-muted-foreground">
          <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
          {t('Loading citation records…')}
        </div>
      ) : null}

      {current && visibleRecords.length === 0 && current.state === 'ready' ? (
        <p className="py-3 text-sm text-muted-foreground">
          {direction === 'references'
            ? t('No references were returned for this paper.')
            : t('No citing papers were returned for this paper.')}
        </p>
      ) : null}

      {visibleRecords.length > 0 ? (
        <ul className="divide-y divide-border rounded-lg border border-border">
          {visibleRecords.map((record) => {
            const receipt = receipts[record.paperId]
            const externalUrl = safeExternalUrl(record.item)
            const authors = creatorLabel(record.item)
            const publication = publicationSummary(record.item)
            return (
              <li key={record.paperId} className="space-y-2 p-3">
                <div className="flex items-start gap-3">
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="text-sm font-medium leading-5 text-foreground">
                      {record.item.title}
                    </p>
                    {authors ? <p className="text-xs text-muted-foreground">{authors}</p> : null}
                    {publication ? (
                      <p className="text-xs text-muted-foreground">{publication}</p>
                    ) : null}
                    {externalUrl ? (
                      <ExternalTextLink className="text-xs" href={externalUrl}>
                        {citationProviderLabel(record.paperId) ?? t('Citation source')}
                      </ExternalTextLink>
                    ) : null}
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1.5">
                    <Button
                      type="button"
                      variant="outline"
                      size="xs"
                      disabled={Boolean(receipt) || savingPaperId === record.paperId}
                      onClick={() => void stage(record)}
                    >
                      {savingPaperId === record.paperId ? (
                        <LoaderCircle className="size-3 animate-spin" aria-hidden="true" />
                      ) : receipt ? (
                        <BookOpen className="size-3" aria-hidden="true" />
                      ) : (
                        <Plus className="size-3" aria-hidden="true" />
                      )}
                      {receipt === 'in-library'
                        ? t('In Library')
                        : receipt === 'staged'
                          ? t('In Inbox')
                          : t('Stage in Inbox')}
                    </Button>
                    {current?.resolutionToken ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="xs"
                        disabled={loading === direction}
                        onClick={() => explore(record)}
                      >
                        {t('Explore')}
                        <ChevronRight className="size-3" aria-hidden="true" />
                      </Button>
                    ) : null}
                  </div>
                </div>
                {record.item.abstract ? (
                  <details className="text-xs text-muted-foreground">
                    <summary className="cursor-pointer font-medium text-foreground/80">
                      {t('Abstract')}
                    </summary>
                    <p className="mt-1.5 whitespace-pre-wrap leading-5">{record.item.abstract}</p>
                  </details>
                ) : null}
              </li>
            )
          })}
        </ul>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">
          {current?.provider
            ? t('Source: {{source}}', {
                source: citationProviderLabel(current.provider) ?? t('Citation source')
              })
            : null}
          {current && visibleRecords.length > 0
            ? ` · ${t('{{count}} loaded', {
                count: visibleRecords.length,
                defaultValue_one: '{{count}} loaded'
              })}`
            : null}
        </p>
        <div className="flex items-center gap-2">
          {current?.state === 'unavailable' ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={loading === direction}
              onClick={() =>
                void runLookup(direction, center ? { centerOverride: center } : { refresh: true })
              }
            >
              {loading === direction ? (
                <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <RefreshCw className="size-3.5" aria-hidden="true" />
              )}
              {t('Retry')}
            </Button>
          ) : null}
          {current && current.state !== 'unavailable' && !center ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={loading === direction}
              onClick={() => {
                setResults((previous) => {
                  const next = { ...previous }
                  delete next[direction]
                  return next
                })
                void runLookup(direction, { refresh: true })
              }}
            >
              <RefreshCw className="size-3.5" aria-hidden="true" />
              {t('Refresh')}
            </Button>
          ) : null}
          {hasMore ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={loading === direction}
              onClick={() => void runLookup(direction, { expand: true })}
            >
              {loading === direction ? (
                <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />
              ) : null}
              {t('Load more')}
            </Button>
          ) : !current ? (
            <Button
              type="button"
              size="sm"
              disabled={Boolean(loading)}
              onClick={() => void runLookup(direction)}
            >
              {loading === direction ? (
                <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />
              ) : null}
              {direction === 'references' ? t('Find references') : t('Find citing papers')}
            </Button>
          ) : null}
        </div>
      </div>
    </section>
  )
}

const citationProviderLabel = (provider: string): string | undefined =>
  provider.startsWith('europe-pmc')
    ? 'Europe PMC'
    : provider.startsWith('opencitations')
      ? 'OpenCitations'
      : undefined
