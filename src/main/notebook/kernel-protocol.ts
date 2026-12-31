// Wire protocol shared between the Node kernel driver and the Python/R exec-loop scripts.
import { notebookExecutionContextSchema } from '@aipoch/reproducibility/execution-context'

import type { NotebookEnvironmentPackage } from '@aipoch/environment/contracts'
import type { NotebookLiveEnvironmentOverlay } from '../../shared/notebook'
import type { NotebookNamespaceVariable } from '../../shared/notebook'

export type KernelLoopFigure = { mime: string; path: string }

// A bounded slice of kernel stdout/stderr emitted while the cell is still running. R cannot write
// protocol frames from inside a sink, so it announces an output file instead and the host tails it.
export type KernelLoopOutputChunk = {
  reqId: string
  seq: number
  stream: 'stdout' | 'stderr'
  text: string
}

export type KernelLoopStreamStart = {
  reqId: string
  path: string
}

export type KernelLoopFrame =
  | { kind: 'response'; response: KernelLoopResponse }
  | { kind: 'chunk'; chunk: KernelLoopOutputChunk }
  | { kind: 'stream-start'; start: KernelLoopStreamStart }

export type KernelLoopResponse = {
  reqId: string
  stdout: string
  stderr: string
  error: string | null
  // True only when this request consumed a process-level interrupt. R uses this acknowledgement to
  // distinguish a cancelled request from a normal response that raced ahead of SIGINT delivery.
  interruptAck?: boolean
  executionStarted?: boolean
  // 1-based source line of the failing statement when the loop can attribute one (R); null otherwise.
  errorLine: number | null
  result: string | null
  cwd: string
  figures: KernelLoopFigure[]
  outputTruncated?: boolean
  environmentOverlay?: NotebookLiveEnvironmentOverlay
  namespace?: {
    variableCount: number
    variablesTruncated: boolean
    variables: NotebookNamespaceVariable[]
  }
}

// Env var the driver sets so a loop script knows where to write captured figure files.
export const KERNEL_FIGURES_DIR_ENV = 'OPEN_SCIENCE_KERNEL_FIGURES_DIR'
// Env var the driver sets so the R loop creates per-request stdout files in an app-owned directory
// the host is willing to tail. Never accept an arbitrary path from the kernel.
export const KERNEL_STREAM_DIR_ENV = 'OPEN_SCIENCE_KERNEL_STREAM_DIR'

const parseEnvironmentPackage = (value: unknown): NotebookEnvironmentPackage | undefined => {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return undefined
  const pkg = value as Record<string, unknown>
  const name = typeof pkg.name === 'string' ? pkg.name.trim() : ''
  const ecosystem = pkg.ecosystem
  const versionStatus = pkg.version_status
  if (
    !name ||
    (ecosystem !== 'python' && ecosystem !== 'r') ||
    (versionStatus !== 'known' && versionStatus !== 'unavailable')
  ) {
    return undefined
  }
  const allowedSources = new Set<NotebookEnvironmentPackage['evidenceSources'][number]>([
    'python-importlib-metadata',
    'python-kernel-modules',
    'r-installed-packages',
    'r-session-info'
  ])
  const evidenceSources = Array.isArray(pkg.evidence_sources)
    ? pkg.evidence_sources.filter(
        (source): source is NotebookEnvironmentPackage['evidenceSources'][number] =>
          typeof source === 'string' &&
          allowedSources.has(source as NotebookEnvironmentPackage['evidenceSources'][number])
      )
    : []
  const loadedState = pkg.loaded_state
  const priority = pkg.priority
  return {
    name,
    ...(typeof pkg.version === 'string' && pkg.version ? { version: pkg.version } : {}),
    versionStatus,
    ecosystem,
    evidenceSources,
    ...(loadedState === 'attached' ||
    loadedState === 'loaded' ||
    loadedState === 'installed-only' ||
    loadedState === 'unknown'
      ? { loadedState }
      : {}),
    ...(typeof pkg.library_rank === 'number' && Number.isInteger(pkg.library_rank)
      ? { libraryRank: pkg.library_rank }
      : {}),
    ...(ecosystem === 'r' &&
    (pkg.library_scope === 'environment' ||
      pkg.library_scope === 'user' ||
      pkg.library_scope === 'system' ||
      pkg.library_scope === 'unknown')
      ? { libraryScope: pkg.library_scope }
      : {}),
    ...(typeof pkg.built_for_runtime === 'string' && pkg.built_for_runtime
      ? { builtForRuntime: pkg.built_for_runtime }
      : {}),
    ...(priority === 'base' || priority === 'recommended' || priority === 'other'
      ? { priority }
      : {})
  }
}

const parseEnvironmentOverlay = (value: unknown): NotebookLiveEnvironmentOverlay | undefined => {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return undefined
  const environment = value as Record<string, unknown>
  const context = notebookExecutionContextSchema.safeParse(environment.execution_context)
  const packages = Array.isArray(environment.packages)
    ? environment.packages
        .map(parseEnvironmentPackage)
        .filter((pkg): pkg is NotebookEnvironmentPackage => pkg !== undefined)
    : []
  return {
    ...(context.success ? { executionContext: context.data } : {}),
    ...(typeof environment.runtime_version === 'string' && environment.runtime_version
      ? { runtimeVersion: environment.runtime_version }
      : {}),
    packages
  }
}

const parseWireText = (value: Record<string, unknown>, field: string): string | undefined => {
  const plain = value[field]
  if (typeof plain === 'string') return plain
  const encoded = value[`${field}_base64`]
  if (typeof encoded !== 'string') return undefined
  try {
    return Buffer.from(encoded, 'base64').toString('utf8')
  } catch {
    return undefined
  }
}

const parseNamespaceVariable = (value: unknown): NotebookNamespaceVariable | undefined => {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return undefined
  const variable = value as Record<string, unknown>
  const name = parseWireText(variable, 'name')
  const type = parseWireText(variable, 'type')
  const preview = parseWireText(variable, 'preview')
  if (!name || type === undefined || preview === undefined) return undefined
  const shape = parseWireText(variable, 'shape')
  return {
    name,
    type,
    ...(typeof variable.size_bytes === 'number' &&
    Number.isSafeInteger(variable.size_bytes) &&
    variable.size_bytes >= 0
      ? { sizeBytes: variable.size_bytes }
      : {}),
    ...(shape ? { shape } : {}),
    preview,
    ...(variable.preview_truncated === true ? { previewTruncated: true } : {}),
    ...(variable.is_private === true ? { private: true } : {})
  }
}

const parseNamespace = (value: unknown): KernelLoopResponse['namespace'] | undefined => {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return undefined
  const namespace = value as Record<string, unknown>
  const variableCount = namespace.variable_count
  if (!Number.isSafeInteger(variableCount) || (variableCount as number) < 0) return undefined
  return {
    variableCount: variableCount as number,
    variablesTruncated: namespace.variables_truncated === true,
    variables: Array.isArray(namespace.variables)
      ? namespace.variables
          .map(parseNamespaceVariable)
          .filter((variable): variable is NotebookNamespaceVariable => variable !== undefined)
      : []
  }
}

const parseLoopResponseObject = (obj: Record<string, unknown>): KernelLoopResponse => {
  const figures: KernelLoopFigure[] = Array.isArray(obj.figures)
    ? obj.figures
        .filter((f): f is Record<string, unknown> => typeof f === 'object' && f !== null)
        .map((f) => ({ mime: String(f.mime), path: String(f.path) }))
    : []
  const environmentOverlay = parseEnvironmentOverlay(obj.environment)
  const namespace = parseNamespace(obj.namespace)

  return {
    reqId: typeof obj.req_id === 'string' ? obj.req_id : '',
    stdout: typeof obj.stdout === 'string' ? obj.stdout : '',
    stderr: typeof obj.stderr === 'string' ? obj.stderr : '',
    error: typeof obj.error === 'string' ? obj.error : null,
    ...(typeof obj.execution_started === 'boolean'
      ? { executionStarted: obj.execution_started }
      : {}),
    ...(typeof obj.interrupt_ack === 'boolean' ? { interruptAck: obj.interrupt_ack } : {}),
    errorLine:
      typeof obj.error_line === 'number' && Number.isFinite(obj.error_line) ? obj.error_line : null,
    result: typeof obj.result === 'string' ? obj.result : null,
    cwd: typeof obj.cwd === 'string' ? obj.cwd : '',
    figures,
    ...(obj.output_truncated === true ? { outputTruncated: true } : {}),
    ...(environmentOverlay ? { environmentOverlay } : {}),
    ...(namespace ? { namespace } : {})
  }
}

// A live-output frame is deliberately small and self-describing. Anything else with a req_id keeps
// the historical response shape, so an older loop never needs a migration.
const parseLoopChunk = (obj: Record<string, unknown>): KernelLoopOutputChunk | null => {
  if (obj.type !== 'output_chunk') return null
  if (typeof obj.stream_req_id !== 'string' || obj.stream_req_id.length === 0) return null
  if (obj.stream !== 'stdout' && obj.stream !== 'stderr') return null
  if (typeof obj.text !== 'string' || obj.text.length === 0) return null
  const seq = obj.seq
  if (typeof seq !== 'number' || !Number.isSafeInteger(seq) || seq < 1) return null
  return { reqId: obj.stream_req_id, seq, stream: obj.stream, text: obj.text }
}

const parseLoopStreamStart = (obj: Record<string, unknown>): KernelLoopStreamStart | null => {
  if (obj.type !== 'output_stream') return null
  if (typeof obj.stream_req_id !== 'string' || obj.stream_req_id.length === 0) return null
  if (typeof obj.path !== 'string' || obj.path.length === 0) return null
  return { reqId: obj.stream_req_id, path: obj.path }
}

// Classifies one loop stdout line. Returns null for unrelated noise, since user code can still write
// to a native descriptor the loop does not own.
export function parseLoopFrame(line: string): KernelLoopFrame | null {
  let parsed: unknown
  try {
    parsed = JSON.parse(line)
  } catch {
    return null
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return null
  const obj = parsed as Record<string, unknown>
  if (obj.type === 'output_chunk') {
    const chunk = parseLoopChunk(obj)
    return chunk ? { kind: 'chunk', chunk } : null
  }
  if (obj.type === 'output_stream') {
    const streamStart = parseLoopStreamStart(obj)
    return streamStart ? { kind: 'stream-start', start: streamStart } : null
  }
  // A typed frame that this host does not understand must never settle the in-flight request as an
  // empty response. Forward compatibility is better served by ignoring it.
  if (typeof obj.type === 'string') return null
  return { kind: 'response', response: parseLoopResponseObject(obj) }
}

// Parses one loop stdout line (snake_case wire fields -> camelCase). Returns null when the line is
// not valid JSON or not an object, and for incremental frames that are not a terminal response.
export function parseLoopResponse(line: string): KernelLoopResponse | null {
  const frame = parseLoopFrame(line)
  return frame?.kind === 'response' ? frame.response : null
}

// One JSON line + newline for the Python loop's stdin protocol; key order is stable so the wire
// format is deterministic across runs.
export function framePythonRequest(
  reqId: string,
  code: string,
  controlInvocationId?: string,
  protectedDirs?: readonly string[],
  pythonRandomState?: import('@aipoch/reproducibility/execution-context').NotebookExecutionContext['before']['pythonRandomState'],
  replPublisher?: string
): string {
  return `${JSON.stringify({
    req_id: reqId,
    code,
    ...(controlInvocationId ? { control_invocation_id: controlInvocationId } : {}),
    ...(protectedDirs?.length ? { protected_dirs: protectedDirs } : {}),
    ...(pythonRandomState ? { python_random_state: pythonRandomState } : {}),
    ...(replPublisher ? { repl_publisher: replPublisher } : {})
  })}\n`
}

export function framePythonNamespaceRequest(reqId: string, includePrivate: boolean): string {
  return `${JSON.stringify({
    req_id: reqId,
    operation: 'inspect_namespace',
    include_private: includePrivate
  })}\n`
}

// R length-prefixed frame: a "<reqId> <codeByteLength>\n" header followed by the exact UTF-8 code
// bytes. The byte length (not JS string length) lets the R side read a precise number of bytes for
// multibyte code.
export function frameRRequest(reqId: string, code: string): Buffer {
  return frameRBody(reqId, code)
}

const frameRBody = (reqId: string, body: string, operation?: string): Buffer => {
  const bodyBuf = Buffer.from(body, 'utf8')
  const header = Buffer.from(
    `${reqId} ${bodyBuf.byteLength}${operation ? ` ${operation}` : ''}\n`,
    'utf8'
  )
  return Buffer.concat([header, bodyBuf])
}

export function frameRNamespaceRequest(reqId: string, includePrivate: boolean): Buffer {
  return frameRBody(reqId, includePrivate ? 'private' : '', 'inspect_namespace')
}
