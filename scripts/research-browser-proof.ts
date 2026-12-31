import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { mkdir, stat, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'

import { app } from 'electron'

import { createResearchBrowserToolHandlers } from '../src/main/connectors/research-browser'
import { SOMA_RESEARCH_BROWSER_SOURCES } from '../src/shared/soma-research-browser'

type Tool = (args: Record<string, unknown>, context: Record<string, unknown>) => Promise<unknown>

type SnapshotElement = {
  ref: string
  tag: string
  id?: string
  className?: string
  role: string
  label: string
  name: string
  type: string
  value: string
  href?: string
}

type Snapshot = {
  url: string
  title: string
  text: string
  textTotalChars: number
  textTruncated: boolean
  headings: string[]
  elements: SnapshotElement[]
  links: Array<{ text: string; href: string }>
  tables: Array<{ index: number; caption: string; rows: number; columns: number }>
  capturedAt: string
  contentTrust: string
}

type DownloadReceipt = {
  sourceUrl: string
  filename: string
  savedPath: string
  sizeBytes: number
  sha256: string
  capturedAt: string
  contentTrust: string
}

type SourceEvidence = {
  id: string
  name: string
  entryUrl: string
  startedAt: string
  stages: Array<Record<string, unknown>>
  downloads: DownloadReceipt[]
  passed: boolean
  error?: Record<string, unknown>
  finishedAt?: string
}

const outputRoot = resolve(process.env.SOMA_RESEARCH_BROWSER_PROOF_OUTPUT ?? '.artifacts/research-browser-proof')
const userDataRoot = resolve(
  process.env.SOMA_RESEARCH_BROWSER_PROOF_USER_DATA ?? join(outputRoot, 'electron-user-data')
)

app.disableHardwareAcceleration()
app.setPath('userData', userDataRoot)
app.on('window-all-closed', () => undefined)

const handlers = createResearchBrowserToolHandlers({
  captureRoot: join(outputRoot, 'captures'),
  idleMs: 120_000
})

const call = async (method: string, args: Record<string, unknown>, sessionId: string): Promise<unknown> => {
  const handler = handlers[`research-browser/${method}`] as Tool | undefined
  if (!handler) throw new Error(`Missing Research Browser handler: ${method}`)
  return handler(args, { sessionId, origin: 'internal' })
}

const errorFields = (error: unknown): Record<string, unknown> =>
  error instanceof Error
    ? { name: error.name, message: error.message, stack: error.stack }
    : { message: String(error) }

const summarizeSnapshot = (snapshot: Snapshot): Record<string, unknown> => ({
  url: snapshot.url,
  title: snapshot.title,
  textTotalChars: snapshot.textTotalChars,
  textTruncated: snapshot.textTruncated,
  headings: snapshot.headings,
  elements: snapshot.elements,
  links: snapshot.links,
  tables: snapshot.tables,
  text: snapshot.text.slice(0, 6000),
  capturedAt: snapshot.capturedAt,
  contentTrust: snapshot.contentTrust
})

const snapshotOf = async (sourceId: string, sessionId: string): Promise<Snapshot> =>
  (await call('snapshot_page', { sourceId, maxChars: 30000 }, sessionId)) as Snapshot

const runStage = async (
  evidence: SourceEvidence,
  name: string,
  work: () => Promise<Record<string, unknown>>
): Promise<Record<string, unknown>> => {
  const startedAt = new Date().toISOString()
  const stage: Record<string, unknown> = { name, startedAt }
  try {
    Object.assign(stage, await work())
    stage.passed = true
  } catch (error) {
    stage.passed = false
    stage.error = errorFields(error)
    throw error
  } finally {
    stage.finishedAt = new Date().toISOString()
    evidence.stages.push(stage)
  }
  return stage
}

const hashFile = async (path: string): Promise<string> =>
  new Promise((resolveHash, reject) => {
    const hash = createHash('sha256')
    const stream = createReadStream(path)
    stream.on('data', (chunk) => hash.update(chunk))
    stream.on('error', reject)
    stream.on('end', () => resolveHash(hash.digest('hex')))
  })

const searchResultCount = (text: string): number | undefined => {
  const match = text.match(/共检索到\s*([\d,]+)\s*个/u)
  return match ? Number(match[1].replaceAll(',', '')) : undefined
}

const findChiCtrSearchButton = (elements: SnapshotElement[]): SnapshotElement | undefined =>
  elements.find((element) => /^搜索$/u.test(element.label.trim())) ||
  elements.find((element) => /^search$/iu.test(element.label.trim())) ||
  elements.find(
    (element) =>
      element.tag === 'input' &&
      ['submit', 'button'].includes(element.type.toLowerCase()) &&
      /搜索|检索|search/iu.test(`${element.label} ${element.value}`)
  )

const verifyDownload = async (receipt: DownloadReceipt): Promise<Record<string, unknown>> => {
  const file = await stat(receipt.savedPath)
  const sha256 = await hashFile(receipt.savedPath)
  return {
    fileExists: file.isFile(),
    diskSizeBytes: file.size,
    receiptSizeMatches: file.size === receipt.sizeBytes,
    recomputedSha256: sha256,
    receiptSha256Matches: sha256 === receipt.sha256
  }
}

const proveNhanes = async (evidence: SourceEvidence, sessionId: string): Promise<void> => {
  const sourceId = evidence.id

  await runStage(evidence, 'opened-latest-release-page', async () => {
    const opened = await call(
      'open_source',
      { sourceId, path: 'https://wwwn.cdc.gov/nchs/nhanes/DataReleases/Latest.aspx' },
      sessionId
    )
    const snapshot = await snapshotOf(sourceId, sessionId)
    return { opened, snapshot: summarizeSnapshot(snapshot) }
  })

  await runStage(evidence, 'opened-demographics-data-page', async () => {
    const opened = await call(
      'open_source',
      {
        sourceId,
        path: 'https://wwwn.cdc.gov/nchs/nhanes/search/datapage.aspx?Component=Demographics&Cycle=2021-2023'
      },
      sessionId
    )
    const snapshot = await snapshotOf(sourceId, sessionId)
    const dataLinks = snapshot.elements.filter(
      (element) => element.href && /\.xpt(?:$|[?#])/iu.test(element.href)
    )
    if (dataLinks.length === 0) throw new Error('No official XPT download link was exposed on the NHANES data page.')
    return {
      opened,
      snapshot: summarizeSnapshot(snapshot),
      officialXptLinks: dataLinks
    }
  })

  const downloadStage = await runStage(evidence, 'downloaded-official-xpt', async () => {
    const snapshot = await snapshotOf(sourceId, sessionId)
    const target = snapshot.elements.find(
      (element) => element.href && /\.xpt(?:$|[?#])/iu.test(element.href)
    )
    if (!target) throw new Error('The official XPT link disappeared before download.')
    const receipt = (await call(
      'download',
      { sourceId, ref: target.ref },
      sessionId
    )) as DownloadReceipt
    evidence.downloads.push(receipt)
    return {
      target,
      receipt,
      verification: await verifyDownload(receipt)
    }
  })

  const receipt = downloadStage.receipt as DownloadReceipt
  const verification = downloadStage.verification as Record<string, unknown>
  if (verification.fileExists !== true || verification.receiptSha256Matches !== true) {
    throw new Error('The NHANES download did not pass independent file and SHA-256 verification.')
  }
  if (receipt.sizeBytes === 0) throw new Error('The NHANES download was empty.')

  await runStage(evidence, 'captured-download-result-screenshot', async () => ({
    screenshot: await call('screenshot', { sourceId }, sessionId)
  }))
}

const proveWhoIctrp = async (evidence: SourceEvidence, sessionId: string): Promise<void> => {
  const sourceId = evidence.id
  let formRefs: Record<string, unknown> = {}

  await runStage(evidence, 'opened-search-portal', async () => {
    const opened = await call('open_source', { sourceId }, sessionId)
    const snapshot = await snapshotOf(sourceId, sessionId)
    const input = snapshot.elements.find((element) => element.name === 'TextBox1' && element.tag === 'input')
    const submit = snapshot.elements.find(
      (element) => element.name === 'Button1' && element.tag === 'input' && element.type === 'submit'
    )
    if (!input || !submit) throw new Error('The WHO ICTRP search form was not fully exposed in the snapshot.')
    formRefs = { input, submit }
    return { opened, snapshot: summarizeSnapshot(snapshot), form: formRefs }
  })

  const input = formRefs.input as SnapshotElement
  const submit = formRefs.submit as SnapshotElement
  await runStage(evidence, 'submitted-real-query-obesity', async () => {
    const filled = await call(
      'interact',
      { sourceId, action: 'fill', ref: input.ref, value: 'obesity' },
      sessionId
    )
    const clicked = await call(
      'interact',
      { sourceId, action: 'submit', ref: submit.ref },
      sessionId
    )
    const waited = await call(
      'wait',
      { sourceId, milliseconds: 15000 },
      sessionId
    )
    return { query: 'obesity', filled, clicked, waited }
  })

  await runStage(evidence, 'captured-real-search-results', async () => {
    const snapshot = await snapshotOf(sourceId, sessionId)
    const candidateTables = snapshot.tables.filter((table) => table.rows > 3)
    const tables: Array<Record<string, unknown>> = []
    for (const candidate of candidateTables.slice(0, 8)) {
      const table = (await call(
        'read_table',
        { sourceId, tableIndex: candidate.index, maxRows: 12, maxColumns: 8 },
        sessionId
      )) as Record<string, unknown>
      tables.push(table)
      const rows = table.rows as string[][]
      if (rows.slice(0, 4).some((row) => row.some((cell) => /obesity/iu.test(cell)))) break
    }
    if (tables.length === 0) throw new Error('The WHO ICTRP query did not expose a readable result table.')
    const screenshot = await call('screenshot', { sourceId }, sessionId)
    return { snapshot: summarizeSnapshot(snapshot), tables, screenshot }
  })
}

const proveChiCtr = async (evidence: SourceEvidence, sessionId: string): Promise<void> => {
  const sourceId = evidence.id
  let searchSucceeded = false

  await runStage(evidence, 'opened-project-search-from-official-home', async () => {
    const opened = await call(
      'open_source',
      { sourceId, path: 'https://www.chictr.org.cn/index.html' },
      sessionId
    )
    await call('wait', { sourceId, milliseconds: 3000 }, sessionId)
    const homeSnapshot = await snapshotOf(sourceId, sessionId)
    const searchLink = homeSnapshot.elements.find(
      (element) => element.href && /searchproj\.html(?:$|[?#])/iu.test(element.href)
    )
    if (!searchLink) throw new Error('The official ChiCTR home page did not expose its public project-search link.')
    const clicked = await call(
      'interact',
      { sourceId, action: 'click', ref: searchLink.ref },
      sessionId
    )
    let waited = await call('wait', { sourceId, milliseconds: 10000 }, sessionId)
    const snapshot = await snapshotOf(sourceId, sessionId)
    let resolvedSnapshot = snapshot
    if (!snapshot.elements.some((element) => element.tag === 'input' && element.type !== 'password')) {
      await call('wait', { sourceId, milliseconds: 10000 }, sessionId)
      resolvedSnapshot = await snapshotOf(sourceId, sessionId)
      waited = await call('wait', { sourceId, milliseconds: 1000 }, sessionId)
    }
    const textInputs = resolvedSnapshot.elements.filter(
      (element) =>
        element.tag === 'input' &&
        element.type !== 'password' &&
        ['', 'text', 'search'].includes(element.type.toLowerCase())
    )
    const passwordInputs = resolvedSnapshot.elements.filter(
      (element) => element.tag === 'input' && element.type.toLowerCase() === 'password'
    )
    const submit = findChiCtrSearchButton(resolvedSnapshot.elements)
    return {
      opened,
      homeSnapshot: summarizeSnapshot(homeSnapshot),
      searchLink,
      clicked,
      waited,
      snapshot: summarizeSnapshot(resolvedSnapshot),
      textInputs,
      submit,
      passwordInputsRedacted: passwordInputs.map((element) => ({
        ref: element.ref,
        tag: element.tag,
        type: element.type,
        name: element.name
      })),
      boundary: 'Password fields are reported as metadata only; the proof never fills or submits credentials.'
    }
  })

  const snapshot = await snapshotOf(sourceId, sessionId)
  const textInput =
    snapshot.elements.find((element) => element.tag === 'input' && element.id === 'topic') ||
    snapshot.elements.find(
      (element) =>
        element.tag === 'input' &&
        element.type !== 'password' &&
        ['', 'text', 'search'].includes(element.type.toLowerCase())
    )
  const submit = findChiCtrSearchButton(snapshot.elements)
  const resultCountBefore = searchResultCount(snapshot.text)
  if (textInput && submit) {
    await runStage(evidence, 'submitted-real-project-query', async () => {
      const filled = await call(
        'interact',
        { sourceId, action: 'fill', ref: textInput.ref, value: '肥胖' },
        sessionId
      )
      const clicked = await call(
        'interact',
        {
          sourceId,
          action:
            submit.tag === 'input' || submit.tag === 'button'
              ? 'submit'
              : 'click',
          ref: submit.ref
        },
        sessionId
      )
      const waited = await call('wait', { sourceId, milliseconds: 8000 }, sessionId)
      const resultSnapshot = await snapshotOf(sourceId, sessionId)
      const screenshot = await call('screenshot', { sourceId }, sessionId)
      const resultCountAfter = searchResultCount(resultSnapshot.text)
      searchSucceeded =
        resultCountBefore !== undefined &&
        resultCountAfter !== undefined &&
        resultCountAfter !== resultCountBefore &&
        resultSnapshot.tables.some((table) => table.rows > 1)
      return {
        query: '肥胖',
        filled,
        clicked,
        waited,
        resultSnapshot: summarizeSnapshot(resultSnapshot),
        screenshot,
        resultCountBefore,
        resultCountAfter,
        observedQueryInResults: resultSnapshot.text.includes('肥胖'),
        observedResultTable: resultSnapshot.tables.some((table) => table.rows > 1),
        boundary: 'No login, access-control, or verification bypass was attempted.'
      }
    })
  }

  await runStage(evidence, 'downloaded-official-public-index', async () => {
    await call('open_source', { sourceId, path: 'https://www.chictr.org.cn/index.html' }, sessionId)
    const waited = await call('wait', { sourceId, milliseconds: 3000 }, sessionId)
    const homeSnapshot = await snapshotOf(sourceId, sessionId)
    const target = homeSnapshot.elements.find(
      (element) => element.href && /\.xlsx(?:$|[?#])/iu.test(element.href)
    )
    if (!target) throw new Error('No official ChiCTR XLSX link was exposed on the public home page.')
    const receipt = (await call(
      'download',
      { sourceId, ref: target.ref },
      sessionId
    )) as DownloadReceipt
    evidence.downloads.push(receipt)
    return {
      target,
      waited,
      snapshot: summarizeSnapshot(homeSnapshot),
      receipt,
      verification: await verifyDownload(receipt)
    }
  })

  const indexStage = evidence.stages.find((stage) => stage.name === 'downloaded-official-public-index')
  if (!indexStage || indexStage.passed !== true) {
    throw new Error('The ChiCTR public index download did not complete.')
  }
  const verification = indexStage.verification as Record<string, unknown>
  if (verification.fileExists !== true || verification.receiptSha256Matches !== true) {
    throw new Error('The ChiCTR download did not pass independent file and SHA-256 verification.')
  }
  evidence.stages.push({
    name: 'search-outcome-recorded',
    passed: searchSucceeded,
    note: searchSucceeded
      ? 'A real public search was executed and the observed result text/table is recorded above.'
      : 'No safe public search form was exposed after challenge resolution; the official public index was still downloaded.'
  })
  if (!searchSucceeded) {
    throw new Error('No verified ChiCTR project-search result was obtained from the public search form.')
  }
}

const run = async (): Promise<void> => {
  await app.whenReady()
  await mkdir(outputRoot, { recursive: true })
  const evidence: Record<string, unknown> = {
    startedAt: new Date().toISOString(),
    electronVersion: process.versions.electron,
    chromeVersion: process.versions.chrome,
    platform: process.platform,
    arch: process.arch,
    outputRoot,
    sources: []
  }
  const sources = evidence.sources as SourceEvidence[]

  const only = process.env.SOMA_RESEARCH_BROWSER_PROOF_ONLY?.trim()
  const selectedSources = only
    ? SOMA_RESEARCH_BROWSER_SOURCES.filter(
        (source) => source.slug === only || source.id === only
      )
    : SOMA_RESEARCH_BROWSER_SOURCES
  if (only && selectedSources.length === 0) throw new Error(`Unknown proof source: ${only}`)

  for (const source of selectedSources) {
    const sessionId = `proof-${source.slug}`
    const record: SourceEvidence = {
      id: source.id,
      name: source.name,
      entryUrl: source.entryUrl,
      startedAt: new Date().toISOString(),
      stages: [],
      downloads: [],
      passed: false
    }
    sources.push(record)
    try {
      if (source.slug === 'nhanes') await proveNhanes(record, sessionId)
      else if (source.slug === 'who-ictrp') await proveWhoIctrp(record, sessionId)
      else if (source.slug === 'chictr') await proveChiCtr(record, sessionId)
      else throw new Error(`No proof workflow is defined for ${source.slug}.`)
      record.passed = true
    } catch (error) {
      record.error = errorFields(error)
    } finally {
      record.finishedAt = new Date().toISOString()
      await call('close', {}, sessionId).catch(() => undefined)
      await writeFile(join(outputRoot, 'inspection.json'), JSON.stringify(evidence, null, 2))
    }
  }

  evidence.finishedAt = new Date().toISOString()
  evidence.passed = sources.every((source) => source.passed)
  evidence.summary = sources.map((source) => ({
    id: source.id,
    passed: source.passed,
    stageCount: source.stages.length,
    downloads: source.downloads.map((download) => ({
      filename: download.filename,
      sizeBytes: download.sizeBytes,
      sha256: download.sha256
    }))
  }))
  await writeFile(join(outputRoot, 'inspection.json'), JSON.stringify(evidence, null, 2))
  process.stdout.write(`SOMA_RESEARCH_BROWSER_PROOF ${join(outputRoot, 'inspection.json')}\n`)
  if (!evidence.passed) {
    process.stderr.write('Research Browser proof completed with failed sources.\n')
    process.exitCode = 1
  }
}

run()
  .then(() => app.quit())
  .catch((error) => {
    process.stderr.write(JSON.stringify(errorFields(error), null, 2) + '\n')
    process.exitCode = 1
    app.quit()
  })
