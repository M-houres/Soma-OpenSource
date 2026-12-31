import { mkdir, writeFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

import {
  SOMA_RESEARCH_BROWSER_SOURCES,
  findSomaResearchBrowserSource,
  type SomaResearchBrowserSource
} from '../../shared/soma-research-browser'
import type { ConnectorCallContext } from './service'
import { boundedInteger, resolveResearchBrowserUrl } from './research-browser-policy'

export const RESEARCH_BROWSER_CONTENT_TRUST = 'untrusted-remote-content' as const

export type ResearchBrowserPageInfo = Readonly<{
  url: string
  title: string
}>

export type ResearchBrowserElement = Readonly<{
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
}>

export type ResearchBrowserLink = Readonly<{
  text: string
  href: string
}>

export type ResearchBrowserTableSummary = Readonly<{
  index: number
  caption: string
  rows: number
  columns: number
}>

export type ResearchBrowserSnapshot = Readonly<{
  url: string
  title: string
  text: string
  textTotalChars: number
  textTruncated: boolean
  headings: readonly string[]
  elements: readonly ResearchBrowserElement[]
  links: readonly ResearchBrowserLink[]
  tables: readonly ResearchBrowserTableSummary[]
}>

export type ResearchBrowserDownloadReceipt = Readonly<{
  sourceUrl: string
  filename: string
  savedPath: string
  sizeBytes: number
  sha256: string
}>

export type ResearchBrowserPage = Readonly<{
  load(url: string, signal?: AbortSignal): Promise<void>
  evaluate<T>(script: string, signal?: AbortSignal): Promise<T>
  capturePng(): Promise<Uint8Array>
  download(ref: string, directory: string, signal?: AbortSignal): Promise<ResearchBrowserDownloadReceipt>
  close(): Promise<void>
}>

export type ResearchBrowserPageFactory = (sessionKey: string) => Promise<ResearchBrowserPage>

type ResearchBrowserServiceOptions = {
  createPage?: ResearchBrowserPageFactory
  now?: () => Date
  captureRoot?: string
  idleMs?: number
}

type BrowserSession = {
  page: ResearchBrowserPage
  sourceId?: string
  queue: Promise<void>
  idleTimer?: ReturnType<typeof setTimeout>
  captureDirectory: string
  downloadDirectory: string
}

type BrowserToolArgs = Record<string, unknown>
type BrowserToolHandler = (
  args: BrowserToolArgs,
  context: ConnectorCallContext,
  signal?: AbortSignal
) => Promise<unknown>

const stringArg = (args: BrowserToolArgs, key: string): string => {
  const value = args[key]
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new Error(`Research Browser requires ${key}.`)
  }
  return value.trim()
}

const scriptLiteral = (value: string): string => JSON.stringify(value)

const buildPageInfoScript = (): string => `(() => ({
  url: location.href,
  title: document.title || ''
}))()`

const buildSnapshotScript = (maxChars: number): string => `(() => {
  const limit = ${maxChars};
  const visible = (element) => {
    const style = getComputedStyle(element);
    const rect = element.getBoundingClientRect();
    return style.visibility !== 'hidden' && style.display !== 'none' && rect.width > 0 && rect.height > 0;
  };
  const clean = (value, max = 500) => String(value || '').replace(/\\s+/g, ' ').trim().slice(0, max);
  document.querySelectorAll('[data-soma-browser-ref]').forEach((element) => {
    element.removeAttribute('data-soma-browser-ref');
  });
  const interactive = Array.from(document.querySelectorAll(
    'a[href],button,input,select,textarea,[role="button"],[role="link"],[role="searchbox"],[tabindex]:not([tabindex="-1"]),[onclick],a:not([href]),[class~="button"],[class~="btn"]'
  )).filter(visible).slice(0, 120);
  const elements = interactive.map((element, index) => {
    const ref = 'e' + (index + 1);
    element.setAttribute('data-soma-browser-ref', ref);
    const tag = element.tagName.toLowerCase();
    const type = clean(element.getAttribute('type'), 40);
    const value = type.toLowerCase() === 'password' ? '' : clean(element.value, 200);
    return {
      ref,
      tag,
      ...(element.id ? { id: clean(element.id, 120) } : {}),
      ...(typeof element.className === 'string' && element.className.trim()
        ? { className: clean(element.className, 240) }
        : {}),
      role: clean(element.getAttribute('role'), 40),
      label: clean(
        element.getAttribute('aria-label') ||
        element.getAttribute('title') ||
        element.innerText ||
        element.getAttribute('placeholder'),
        240
      ),
      name: clean(element.getAttribute('name'), 120),
      type,
      value,
      ...(element instanceof HTMLAnchorElement ? { href: clean(element.href, 1000) } : {})
    };
  });
  const links = Array.from(document.querySelectorAll('a[href]'))
    .filter(visible)
    .slice(0, 60)
    .map((anchor) => ({ text: clean(anchor.innerText, 180), href: anchor.href }))
    .filter((link) => /^https?:/i.test(link.href));
  const headings = Array.from(document.querySelectorAll('h1,h2,h3'))
    .filter(visible)
    .slice(0, 40)
    .map((heading) => clean(heading.innerText, 240))
    .filter(Boolean);
  const tables = Array.from(document.querySelectorAll('table')).slice(0, 100).map((table, index) => ({
    index,
    caption: clean(table.caption ? table.caption.innerText : '', 240),
    rows: table.rows ? table.rows.length : 0,
    columns: table.rows && table.rows.length > 0 ? table.rows[0].cells.length : 0
  }));
  const fullText = clean(document.body ? document.body.innerText : '', 1000000);
  return {
    url: location.href,
    title: document.title || '',
    text: fullText.slice(0, limit),
    textTotalChars: fullText.length,
    textTruncated: fullText.length > limit,
    headings,
    elements,
    links,
    tables
  };
})()`

const buildReadPageScript = (offset: number, maxChars: number): string => `(() => {
  const fullText = String(document.body ? document.body.innerText : '').replace(/\\s+/g, ' ').trim();
  return {
    url: location.href,
    title: document.title || '',
    totalChars: fullText.length,
    text: fullText.slice(${offset}, ${offset + maxChars})
  };
})()`

const buildReadTableScript = (tableIndex: number, maxRows: number, maxColumns: number): string => `(() => {
  const clean = (value) => String(value || '').replace(/\\s+/g, ' ').trim().slice(0, 2000);
  const tables = Array.from(document.querySelectorAll('table'));
  const table = tables[${tableIndex}];
  if (!table) throw new Error('Table index ${tableIndex} is not present. Available tables: ' + tables.length + '.');
  const rows = Array.from(table.rows).slice(0, ${maxRows}).map((row) =>
    Array.from(row.cells).slice(0, ${maxColumns}).map((cell) => clean(cell.innerText || cell.textContent))
  );
  return {
    url: location.href,
    title: document.title || '',
    tableIndex: ${tableIndex},
    tableCount: tables.length,
    rowCount: table.rows.length,
    columnCount: rows.reduce((maximum, row) => Math.max(maximum, row.length), 0),
    rows
  };
})()`

const buildInteractScript = (action: string, ref: string, value: string): string => `(() => {
  const element = document.querySelector('[data-soma-browser-ref="' + ${scriptLiteral(ref)} + '"]');
  if (!element) throw new Error('The snapshot ref is no longer present. Take a new snapshot_page.');
  element.scrollIntoView({ block: 'center', inline: 'nearest' });
  const action = ${scriptLiteral(action)};
  const value = ${scriptLiteral(value)};
  const fire = (name, Constructor = Event) => element.dispatchEvent(new Constructor(name, { bubbles: true }));
  if (action === 'click') {
    if (element instanceof HTMLAnchorElement && element.target) element.removeAttribute('target');
    element.click();
  } else if (action === 'fill') {
    if (!(element instanceof HTMLInputElement) && !(element instanceof HTMLTextAreaElement)) {
      throw new Error('fill requires an input or textarea.');
    }
    const prototype = element instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(prototype, 'value')?.set;
    if (setter) setter.call(element, value); else element.value = value;
    fire('input', InputEvent);
    fire('change');
  } else if (action === 'select') {
    if (!(element instanceof HTMLSelectElement)) throw new Error('select requires a select element.');
    element.value = value;
    fire('input');
    fire('change');
  } else if (action === 'press') {
    element.focus();
    const key = value || 'Enter';
    element.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
    element.dispatchEvent(new KeyboardEvent('keyup', { key, bubbles: true }));
  } else if (action === 'submit') {
    const form = element.form || element.closest('form');
    if (!(form instanceof HTMLFormElement)) {
      throw new Error('submit requires an element inside a form.');
    }
    const submitter =
      (element instanceof HTMLButtonElement && element.type === 'submit') ||
      (element instanceof HTMLInputElement && element.type === 'submit')
        ? element
        : undefined;
    if (typeof form.requestSubmit === 'function') form.requestSubmit(submitter);
    else form.submit();
  } else {
    throw new Error('Unsupported interaction action.');
  }
  return { ok: true, action, url: location.href, title: document.title || '' };
})()`

const buildWaitScript = (milliseconds: number, selector?: string): string => {
  if (!selector) return `new Promise((resolve) => setTimeout(() => resolve({ selectorMatched: true }), ${milliseconds}))`
  return `(async () => {
    const selector = ${scriptLiteral(selector)};
    const deadline = Date.now() + ${milliseconds};
    while (Date.now() < deadline) {
      if (document.querySelector(selector)) return { selectorMatched: true };
      await new Promise((resolve) => setTimeout(resolve, 150));
    }
    return { selectorMatched: false };
  })()`
}

const sleepScript = (milliseconds: number): string =>
  `new Promise((resolve) => setTimeout(() => resolve(true), ${milliseconds}))`

export class ResearchBrowserUnavailableError extends Error {
  override readonly name = 'ResearchBrowserUnavailableError'
}

export const createResearchBrowserToolHandlers = (
  options: ResearchBrowserServiceOptions = {}
): Record<string, BrowserToolHandler> => {
  const sessions = new Map<string, BrowserSession>()
  const now = options.now ?? (() => new Date())
  const captureRoot = options.captureRoot ?? join(tmpdir(), 'soma-research-browser')
  const idleMs = options.idleMs ?? 10 * 60 * 1000
  const createPage: ResearchBrowserPageFactory =
    options.createPage ??
    (async () => {
      throw new ResearchBrowserUnavailableError(
        'Research Browser requires the Soma desktop app.'
      )
    })

  const sessionKey = (context: ConnectorCallContext): string => {
    if (!context.sessionId) {
      throw new Error('Research Browser requires an active research conversation.')
    }
    return context.sessionId
  }

  const stopIdleTimer = (session: BrowserSession): void => {
    if (session.idleTimer) clearTimeout(session.idleTimer)
    session.idleTimer = undefined
  }

  const closeSession = async (key: string, session: BrowserSession): Promise<void> => {
    stopIdleTimer(session)
    if (sessions.get(key) === session) sessions.delete(key)
    await session.page.close().catch(() => undefined)
  }

  const scheduleIdleClose = (key: string, session: BrowserSession): void => {
    stopIdleTimer(session)
    session.idleTimer = setTimeout(() => {
      void closeSession(key, session)
    }, idleMs)
    session.idleTimer.unref?.()
  }

  const getSession = async (context: ConnectorCallContext): Promise<{ key: string; session: BrowserSession }> => {
    const key = sessionKey(context)
    const existing = sessions.get(key)
    if (existing) return { key, session: existing }
    const page = await createPage(key)
    const session: BrowserSession = {
      page,
      queue: Promise.resolve(),
      captureDirectory: join(captureRoot, key.replace(/[^a-zA-Z0-9_-]/g, '_'), 'screenshots'),
      downloadDirectory: join(captureRoot, key.replace(/[^a-zA-Z0-9_-]/g, '_'), 'downloads')
    }
    sessions.set(key, session)
    scheduleIdleClose(key, session)
    return { key, session }
  }

  const runExclusive = async <T>(context: ConnectorCallContext, operation: (session: BrowserSession) => Promise<T>): Promise<T> => {
    const { key, session } = await getSession(context)
    const run = session.queue.then(
      () => operation(session),
      () => operation(session)
    )
    session.queue = run.then(
      () => undefined,
      () => undefined
    )
    try {
      return await run
    } finally {
      scheduleIdleClose(key, session)
    }
  }

  const requireSource = (session: BrowserSession, sourceId: string): SomaResearchBrowserSource => {
    const source = findSomaResearchBrowserSource(sourceId)
    if (!source) throw new Error('Unknown Research Browser source. Call list_sources first.')
    if (session.sourceId !== source.id) {
      throw new Error(`Open ${source.name} with open_source before using ${source.id}.`)
    }
    return source
  }

  const pageInfo = async (page: ResearchBrowserPage, signal?: AbortSignal): Promise<ResearchBrowserPageInfo> => {
    const info = await page.evaluate<ResearchBrowserPageInfo>(buildPageInfoScript(), signal)
    return { url: info.url, title: info.title }
  }

  const listSources: BrowserToolHandler = async () => ({
    sources: SOMA_RESEARCH_BROWSER_SOURCES.map((source) => ({
      id: source.id,
      name: source.name,
      slug: source.slug,
      entryUrl: source.entryUrl,
      language: source.language,
      boundaries: source.boundaries
    })),
    contentTrust: RESEARCH_BROWSER_CONTENT_TRUST
  })

  const openSource: BrowserToolHandler = async (args, context, signal) => {
    const sourceId = stringArg(args, 'sourceId')
    const source = findSomaResearchBrowserSource(sourceId)
    if (!source) throw new Error('Unknown Research Browser source. Call list_sources first.')
    const target = typeof args.path === 'string' ? args.path : undefined
    const url = resolveResearchBrowserUrl(source, target)
    return runExclusive(context, async (session) => {
      await session.page.load(url, signal)
      session.sourceId = source.id
      const info = await pageInfo(session.page, signal)
      return {
        sourceId: source.id,
        ...info,
        capturedAt: now().toISOString(),
        contentTrust: RESEARCH_BROWSER_CONTENT_TRUST,
        boundaries: source.boundaries
      }
    })
  }

  const snapshotPage: BrowserToolHandler = async (args, context, signal) => {
    const sourceId = stringArg(args, 'sourceId')
    const maxChars = boundedInteger(args.maxChars, 12000, 1000, 30000)
    return runExclusive(context, async (session) => {
      requireSource(session, sourceId)
      const snapshot = await session.page.evaluate<ResearchBrowserSnapshot>(
        buildSnapshotScript(maxChars),
        signal
      )
      return {
        sourceId,
        ...snapshot,
        capturedAt: now().toISOString(),
        contentTrust: RESEARCH_BROWSER_CONTENT_TRUST
      }
    })
  }

  const readPage: BrowserToolHandler = async (args, context, signal) => {
    const sourceId = stringArg(args, 'sourceId')
    const offset = boundedInteger(args.offset, 0, 0, 500000)
    const maxChars = boundedInteger(args.maxChars, 12000, 1000, 30000)
    return runExclusive(context, async (session) => {
      requireSource(session, sourceId)
      const page = await session.page.evaluate<{
        url: string
        title: string
        totalChars: number
        text: string
      }>(buildReadPageScript(offset, maxChars), signal)
      return {
        sourceId,
        url: page.url,
        capturedAt: now().toISOString(),
        contentTrust: RESEARCH_BROWSER_CONTENT_TRUST,
        offset,
        nextOffset: Math.min(page.totalChars, offset + page.text.length),
        totalChars: page.totalChars,
        text: page.text
      }
    })
  }

  const readTable: BrowserToolHandler = async (args, context, signal) => {
    const sourceId = stringArg(args, 'sourceId')
    const tableIndex = boundedInteger(args.tableIndex, 0, 0, 99)
    const maxRows = boundedInteger(args.maxRows, 100, 1, 500)
    const maxColumns = boundedInteger(args.maxColumns, 30, 1, 50)
    return runExclusive(context, async (session) => {
      requireSource(session, sourceId)
      const table = await session.page.evaluate<{
        url: string
        title: string
        tableIndex: number
        tableCount: number
        rowCount: number
        columnCount: number
        rows: string[][]
      }>(buildReadTableScript(tableIndex, maxRows, maxColumns), signal)
      return {
        sourceId,
        ...table,
        capturedAt: now().toISOString(),
        contentTrust: RESEARCH_BROWSER_CONTENT_TRUST
      }
    })
  }

  const interact: BrowserToolHandler = async (args, context, signal) => {
    const sourceId = stringArg(args, 'sourceId')
    const action = stringArg(args, 'action')
    if (!['click', 'fill', 'select', 'press', 'submit'].includes(action)) {
      throw new Error('Unsupported Research Browser interaction action.')
    }
    const ref = stringArg(args, 'ref')
    const value = typeof args.value === 'string' ? args.value.slice(0, 2000) : ''
    return runExclusive(context, async (session) => {
      requireSource(session, sourceId)
      const result = await session.page.evaluate<{ url: string; title: string }>(
        buildInteractScript(action, ref, value),
        signal
      )
      await session.page.evaluate<boolean>(sleepScript(300), signal)
      const info = await pageInfo(session.page, signal)
      return {
        sourceId,
        action,
        ref,
        ...info,
        capturedAt: now().toISOString(),
        contentTrust: RESEARCH_BROWSER_CONTENT_TRUST,
        observedUrl: result.url
      }
    })
  }

  const wait: BrowserToolHandler = async (args, context, signal) => {
    const sourceId = stringArg(args, 'sourceId')
    const milliseconds = boundedInteger(args.milliseconds, 1000, 100, 15000)
    const selector = typeof args.selector === 'string' ? args.selector.trim() : undefined
    return runExclusive(context, async (session) => {
      requireSource(session, sourceId)
      const result = await session.page.evaluate<{ selectorMatched: boolean }>(
        buildWaitScript(milliseconds, selector),
        signal
      )
      const info = await pageInfo(session.page, signal)
      return {
        sourceId,
        ...info,
        capturedAt: now().toISOString(),
        waitedMs: milliseconds,
        selectorMatched: result.selectorMatched
      }
    })
  }

  const download: BrowserToolHandler = async (args, context, signal) => {
    const sourceId = stringArg(args, 'sourceId')
    const ref = stringArg(args, 'ref')
    return runExclusive(context, async (session) => {
      requireSource(session, sourceId)
      await mkdir(session.downloadDirectory, { recursive: true })
      const receipt = await session.page.download(ref, session.downloadDirectory, signal)
      return {
        sourceId,
        ...receipt,
        capturedAt: now().toISOString(),
        contentTrust: RESEARCH_BROWSER_CONTENT_TRUST
      }
    })
  }

  const screenshot: BrowserToolHandler = async (args, context, signal) => {
    const sourceId = stringArg(args, 'sourceId')
    return runExclusive(context, async (session) => {
      requireSource(session, sourceId)
      await mkdir(session.captureDirectory, { recursive: true })
      const bytes = await session.page.capturePng()
      const savedPath = join(session.captureDirectory, `${now().getTime()}-${randomUUID()}.png`)
      await writeFile(savedPath, bytes)
      const info = await pageInfo(session.page, signal)
      return {
        sourceId,
        ...info,
        savedPath,
        sizeBytes: bytes.byteLength,
        capturedAt: now().toISOString()
      }
    })
  }

  const close: BrowserToolHandler = async (_args, context) => {
    const key = sessionKey(context)
    const session = sessions.get(key)
    if (!session) return { closed: false }
    await session.queue.catch(() => undefined)
    await closeSession(key, session)
    return { closed: true }
  }

  const handlers: Record<string, BrowserToolHandler> = {
    list_sources: listSources,
    open_source: openSource,
    snapshot_page: snapshotPage,
    read_page: readPage,
    read_table: readTable,
    interact,
    wait,
    download,
    screenshot,
    close
  }
  return Object.fromEntries(
    Object.entries(handlers).map(([method, handler]) => [`research-browser/${method}`, handler])
  )
}
