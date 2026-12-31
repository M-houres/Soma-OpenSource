import { spawn, execFile, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { lstat, readFile, readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { promisify } from 'node:util'

import type { NotebookResourceUsage } from '../../shared/notebook'
import { resolveWindowsPowerShellExecutable } from '../windows-powershell'

const execFileAsync = promisify(execFile)

const DEFAULT_SAMPLE_INTERVAL_MS = 15_000
const FINAL_SAMPLE_TIMEOUT_MS = 750
const DISK_MEASUREMENT_TIMEOUT_MS = 4_000
const DISK_BASELINE_WAIT_MS = 750
const WINDOWS_FIRST_SAMPLE_TIMEOUT_MS = 15_000
const WINDOWS_SAMPLE_TIMEOUT_MS = 5_000
const WINDOWS_IDLE_DISPOSE_MS = 5 * 60_000
const WINDOWS_STDERR_LIMIT_BYTES = 8 * 1024
const WINDOWS_CPU_TIME_TO_MS = 1 / 10_000

const WINDOWS_PROCESS_SAMPLE_SCRIPT = `
$ErrorActionPreference = 'SilentlyContinue'
while ($true) {
  $line = [Console]::In.ReadLine()
  if ($null -eq $line) { break }
  if ($line -eq 'quit') { break }
  try {
    $rows = @(Get-CimInstance Win32_Process | ForEach-Object {
      [pscustomobject]@{
        p = [int]$_.ProcessId
        pp = [int]$_.ParentProcessId
        r = [int64]$_.WorkingSetSize
        c = [int64]($_.KernelModeTime + $_.UserModeTime)
      }
    })
    [Console]::Out.WriteLine((ConvertTo-Json -InputObject $rows -Compress))
  } catch {
    $message = $_.Exception.Message.Replace('"', "'")
    [Console]::Out.WriteLine('{"error":"' + $message + '"}')
  }
  [Console]::Out.Flush()
}
`

export type ResourceProcessEntry = Readonly<{
  pid: number
  parentPid: number
  rssBytes: number
  cpuTimeMs: number
}>

export type ResourceProcessTable = readonly ResourceProcessEntry[]

export type DirectoryUsageMeasurement = Readonly<{
  bytes: number
  complete: boolean
}>

export type ResourceProcessTableReader = (
  platform: NodeJS.Platform
) => Promise<ResourceProcessTable>

export type DirectoryUsageReader = (
  root: string,
  signal?: AbortSignal
) => Promise<DirectoryUsageMeasurement>

type ResourceUsageReason =
  | 'process-not-started'
  | 'process-observation-too-short'
  | 'process-sampling-failed'
  | 'process-tree-not-observed'
  | 'disk-observation-failed'
  | 'disk-observation-incomplete'
  | 'disk-baseline-late'

export type NotebookResourceUsageOptions = {
  root?: string
  sampleIntervalMs?: number
  autoSample?: boolean
  platform?: NodeJS.Platform
  now?: () => number
  readProcessTable?: ResourceProcessTableReader
  measureDirectory?: DirectoryUsageReader
}

type UnixClockTicks = Promise<number>

let linuxClockTicks: UnixClockTicks | undefined
let windowsProcessTableReader: WindowsProcessTableReader | undefined
let windowsProcessTableDisposeHookInstalled = false

const positiveFinite = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0

const roundMetric = (value: number): number => Math.max(0, Math.round(value))

const normalizedProcessEntry = (value: unknown): ResourceProcessEntry | undefined => {
  if (typeof value !== 'object' || value === null) return undefined
  const candidate = value as Record<string, unknown>
  if (
    !Number.isSafeInteger(candidate.pid) ||
    Number(candidate.pid) <= 0 ||
    !Number.isSafeInteger(candidate.parentPid) ||
    Number(candidate.parentPid) < 0 ||
    !positiveFinite(candidate.rssBytes) ||
    !positiveFinite(candidate.cpuTimeMs)
  ) {
    return undefined
  }
  return {
    pid: Number(candidate.pid),
    parentPid: Number(candidate.parentPid),
    rssBytes: candidate.rssBytes,
    cpuTimeMs: candidate.cpuTimeMs
  }
}

const parseWindowsProcessTable = (output: string): ResourceProcessTable => {
  const parsed = JSON.parse(output) as unknown
  const rows = Array.isArray(parsed) ? parsed : [parsed]
  return rows.flatMap((row) => {
    if (typeof row !== 'object' || row === null) return []
    const value = row as Record<string, unknown>
    const entry = normalizedProcessEntry({
      pid: value.p,
      parentPid: value.pp,
      rssBytes: value.r,
      cpuTimeMs:
        typeof value.c === 'number' && Number.isFinite(value.c)
          ? value.c * WINDOWS_CPU_TIME_TO_MS
          : undefined
    })
    return entry ? [entry] : []
  })
}

class WindowsProcessTableReader {
  private child: ChildProcessWithoutNullStreams | undefined
  private pending:
    | {
        promise: Promise<ResourceProcessTable>
        resolve: (table: ResourceProcessTable) => void
        reject: (error: Error) => void
        timer: ReturnType<typeof setTimeout>
      }
    | undefined
  private buffer = ''
  private stderr = ''
  private samples = 0
  private disposed = false
  private idleTimer: ReturnType<typeof setTimeout> | undefined

  read(): Promise<ResourceProcessTable> {
    if (this.pending) return this.pending.promise
    this.clearIdleTimer()
    let resolve!: (table: ResourceProcessTable) => void
    let reject!: (error: Error) => void
    const promise = new Promise<ResourceProcessTable>((resolveValue, rejectValue) => {
      resolve = resolveValue
      reject = rejectValue
    })
    const timeoutMs =
      this.samples === 0 ? WINDOWS_FIRST_SAMPLE_TIMEOUT_MS : WINDOWS_SAMPLE_TIMEOUT_MS
    const timer = setTimeout(() => {
      this.fail(new Error('Windows process sampling timed out.'))
    }, timeoutMs)
    timer.unref?.()
    this.pending = { promise, resolve, reject, timer }
    try {
      this.ensureChild()
      this.child?.stdin.write('sample\n')
    } catch (error) {
      this.fail(error instanceof Error ? error : new Error(String(error)))
    }
    return promise
  }

  dispose(): void {
    this.disposed = true
    this.clearIdleTimer()
    this.fail(new Error('Windows process sampler was disposed.'))
    this.child?.kill()
    this.child = undefined
  }

  private ensureChild(): void {
    if (this.child) return
    if (this.disposed) throw new Error('Windows process sampler was disposed.')
    const encoded = Buffer.from(WINDOWS_PROCESS_SAMPLE_SCRIPT, 'utf16le').toString('base64')
    const child = spawn(
      resolveWindowsPowerShellExecutable(),
      ['-NoLogo', '-NoProfile', '-NonInteractive', '-EncodedCommand', encoded],
      { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] }
    )
    this.child = child
    this.buffer = ''
    this.stderr = ''
    child.stdout.setEncoding('utf8')
    child.stderr.setEncoding('utf8')
    child.stdout.on('data', (chunk: string) => this.acceptStdout(chunk))
    child.stderr.on('data', (chunk: string) => {
      this.stderr = (this.stderr + chunk).slice(-WINDOWS_STDERR_LIMIT_BYTES)
    })
    child.stdin.on('error', (error) => {
      if (this.child === child) this.child = undefined
      this.fail(error)
    })
    child.once('error', (error) => {
      if (this.child === child) this.child = undefined
      this.fail(error)
    })
    child.once('exit', (code, signal) => {
      if (this.child !== child) return
      this.child = undefined
      const detail = this.stderr.trim()
      this.fail(
        new Error(
          `Windows process sampler exited (${signal ?? code ?? 'unknown'})` +
            (detail ? `: ${detail}` : '')
        )
      )
    })
  }

  private acceptStdout(chunk: string): void {
    this.buffer += chunk
    for (;;) {
      const newline = this.buffer.indexOf('\n')
      if (newline < 0) return
      const line = this.buffer.slice(0, newline).trim()
      this.buffer = this.buffer.slice(newline + 1)
      if (!line) continue
      const pending = this.pending
      if (!pending) continue
      clearTimeout(pending.timer)
      this.pending = undefined
      try {
        const parsed = JSON.parse(line) as unknown
        if (
          typeof parsed === 'object' &&
          parsed !== null &&
          typeof (parsed as Record<string, unknown>).error === 'string'
        ) {
          throw new Error(String((parsed as Record<string, unknown>).error))
        }
        const table = parseWindowsProcessTable(line)
        this.samples += 1
        pending.resolve(table)
      } catch (error) {
        pending.reject(error instanceof Error ? error : new Error(String(error)))
      }
      this.scheduleIdleDispose()
    }
  }

  private fail(error: Error): void {
    const pending = this.pending
    this.pending = undefined
    if (pending) {
      clearTimeout(pending.timer)
      pending.reject(error)
    }
    this.scheduleIdleDispose()
  }

  private clearIdleTimer(): void {
    if (!this.idleTimer) return
    clearTimeout(this.idleTimer)
    this.idleTimer = undefined
  }

  private scheduleIdleDispose(): void {
    this.clearIdleTimer()
    if (this.disposed || this.pending || !this.child) return
    this.idleTimer = setTimeout(() => {
      this.idleTimer = undefined
      const child = this.child
      this.child = undefined
      this.buffer = ''
      this.stderr = ''
      child?.stdin.end()
      child?.kill()
    }, WINDOWS_IDLE_DISPOSE_MS)
    this.idleTimer.unref?.()
  }
}

const readLinuxClockTicks = (): UnixClockTicks => {
  linuxClockTicks ??= execFileAsync('getconf', ['CLK_TCK'], {
    encoding: 'utf8',
    timeout: 2_000
  })
    .then(({ stdout }) => {
      const ticks = Number(String(stdout).trim())
      return Number.isFinite(ticks) && ticks > 0 ? ticks : 100
    })
    .catch(() => 100)
  return linuxClockTicks
}

const readLinuxProcessTable = async (): Promise<ResourceProcessTable> => {
  const clockTicks = await readLinuxClockTicks()
  let names: string[]
  try {
    names = await readdir('/proc')
  } catch {
    return []
  }
  const entries = await Promise.all(
    names
      .filter((name) => /^\d+$/u.test(name))
      .map(async (name): Promise<ResourceProcessEntry | undefined> => {
        const pid = Number(name)
        try {
          const stat = await readFile(`/proc/${pid}/stat`, 'utf8')
          const close = stat.lastIndexOf(')')
          if (close < 0) return undefined
          const fields = stat
            .slice(close + 2)
            .trim()
            .split(/\s+/u)
          const parentPid = Number(fields[1])
          const cpuTicks = Number(fields[11]) + Number(fields[12])
          if (!Number.isSafeInteger(pid) || !Number.isSafeInteger(parentPid)) return undefined
          let rssBytes = 0
          try {
            const status = await readFile(`/proc/${pid}/status`, 'utf8')
            const rss = /^VmRSS:\s+(\d+)\s+kB$/mu.exec(status)
            if (rss) rssBytes = Number(rss[1]) * 1024
          } catch {
            // A process can exit between stat and status; retain its CPU sample with RSS unknown.
          }
          return normalizedProcessEntry({
            pid,
            parentPid,
            rssBytes,
            cpuTimeMs: (cpuTicks * 1000) / clockTicks
          })
        } catch {
          return undefined
        }
      })
  )
  return entries.filter((entry): entry is ResourceProcessEntry => entry !== undefined)
}

const parsePsCpuTime = (value: string): number => {
  let text = value.trim()
  if (!text) return 0
  let days = 0
  const dash = text.indexOf('-')
  if (dash >= 0) {
    days = Number(text.slice(0, dash))
    text = text.slice(dash + 1)
  }
  const parts = text.split(':').map(Number)
  if (parts.some((part) => !Number.isFinite(part))) return 0
  const seconds =
    parts.length === 3
      ? parts[0] * 3600 + parts[1] * 60 + parts[2]
      : parts.length === 2
        ? parts[0] * 60 + parts[1]
        : parts[0]
  return (days * 86_400 + seconds) * 1000
}

const readDarwinProcessTable = async (): Promise<ResourceProcessTable> => {
  try {
    const { stdout } = await execFileAsync('ps', ['-axo', 'pid=,ppid=,rss=,time='], {
      encoding: 'utf8',
      timeout: 5_000,
      maxBuffer: 8 * 1024 * 1024
    })
    return String(stdout)
      .split('\n')
      .flatMap((line) => {
        const fields = line.trim().split(/\s+/u)
        if (fields.length < 4) return []
        const entry = normalizedProcessEntry({
          pid: Number(fields[0]),
          parentPid: Number(fields[1]),
          rssBytes: Number(fields[2]) * 1024,
          cpuTimeMs: parsePsCpuTime(fields[3])
        })
        return entry ? [entry] : []
      })
  } catch {
    return []
  }
}

export const readHostProcessTable: ResourceProcessTableReader = async (platform) => {
  if (platform === 'win32') {
    windowsProcessTableReader ??= new WindowsProcessTableReader()
    if (!windowsProcessTableDisposeHookInstalled) {
      windowsProcessTableDisposeHookInstalled = true
      process.once('exit', () => windowsProcessTableReader?.dispose())
    }
    return windowsProcessTableReader.read()
  }
  if (platform === 'linux') return readLinuxProcessTable()
  if (platform === 'darwin') return readDarwinProcessTable()
  return []
}

export const selectProcessTree = (
  table: ResourceProcessTable,
  rootPid: number
): ResourceProcessTable => {
  if (!Number.isSafeInteger(rootPid) || rootPid <= 0) return []
  const children = new Map<number, ResourceProcessEntry[]>()
  const byPid = new Map<number, ResourceProcessEntry>()
  for (const entry of table) {
    byPid.set(entry.pid, entry)
    const siblings = children.get(entry.parentPid)
    if (siblings) siblings.push(entry)
    else children.set(entry.parentPid, [entry])
  }
  const result: ResourceProcessEntry[] = []
  const seen = new Set<number>()
  const queue = [rootPid]
  while (queue.length > 0) {
    const pid = queue.shift()!
    if (seen.has(pid)) continue
    seen.add(pid)
    const entry = byPid.get(pid)
    if (!entry) continue
    result.push(entry)
    for (const child of children.get(pid) ?? []) queue.push(child.pid)
  }
  return result
}

const isMissingError = (error: unknown): boolean =>
  typeof error === 'object' &&
  error !== null &&
  'code' in error &&
  (error as { code?: unknown }).code === 'ENOENT'

export const measureDirectoryUsage: DirectoryUsageReader = async (root, signal) => {
  const seen = new Set<string>()
  let bytes = 0
  let complete = true
  const pending = [root]
  while (pending.length > 0) {
    signal?.throwIfAborted()
    const directory = pending.pop()!
    let entries
    try {
      entries = await readdir(directory, { withFileTypes: true })
    } catch (error) {
      if (!isMissingError(error)) complete = false
      continue
    }
    for (const entry of entries) {
      const path = join(directory, entry.name)
      if (entry.isSymbolicLink()) continue
      if (entry.isDirectory()) {
        pending.push(path)
        continue
      }
      if (!entry.isFile()) continue
      try {
        const stats = await lstat(path)
        if (!Number.isFinite(stats.size) || stats.size < 0) {
          complete = false
          continue
        }
        const identity =
          stats.dev === 0 && stats.ino === 0 ? `path:${path}` : `${stats.dev}:${stats.ino}`
        if (seen.has(identity)) continue
        seen.add(identity)
        bytes += stats.size
      } catch (error) {
        if (!isMissingError(error)) complete = false
      }
    }
  }
  return { bytes, complete }
}

const withDeadline = async <T>(
  task: (signal: AbortSignal) => Promise<T>,
  timeoutMs: number,
  outer?: AbortSignal
): Promise<T> => {
  const controller = new AbortController()
  const abort = (): void => controller.abort()
  outer?.addEventListener('abort', abort, { once: true })
  if (outer?.aborted) controller.abort()
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([
      task(controller.signal),
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => {
          controller.abort()
          reject(new Error('Resource measurement timed out.'))
        }, timeoutMs)
        timer.unref?.()
      })
    ])
  } finally {
    if (timer) clearTimeout(timer)
    outer?.removeEventListener('abort', abort)
  }
}

const waitAtMost = async (promise: Promise<unknown>, timeoutMs: number): Promise<boolean> => {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([
      promise.then(
        () => true,
        () => true
      ),
      new Promise<boolean>((resolve) => {
        timer = setTimeout(() => resolve(false), timeoutMs)
        timer.unref?.()
      })
    ])
  } finally {
    if (timer) clearTimeout(timer)
  }
}

export class NotebookResourceUsageSession {
  private readonly startedAt: number
  private readonly root: string | undefined
  private readonly sampleIntervalMs: number
  private readonly autoSample: boolean
  private readonly platform: NodeJS.Platform
  private readonly now: () => number
  private readonly readProcessTable: ResourceProcessTableReader
  private readonly measureDirectory: DirectoryUsageReader
  private readonly reasons = new Set<ResourceUsageReason>()
  private readonly diskStartPromise: Promise<DirectoryUsageMeasurement | undefined>
  private readonly baselineController = new AbortController()
  private rootPid: number | undefined
  private timer: ReturnType<typeof setTimeout> | undefined
  private samplingStarted = false
  private automaticSamplingStarted = false
  private sampleInFlight: Promise<void> | undefined
  private sampleCount = 0
  private lastSampleAt: number | undefined
  private peakRssBytes: number | undefined
  private peakProcessTreeRssBytes: number | undefined
  private peakCpuPercent: number | undefined
  private peakProcessCount: number | undefined
  private cpuTimeMs = 0
  private lastCpuByPid = new Map<number, number>()
  private finishPromise: Promise<NotebookResourceUsage> | undefined
  private diskStart: DirectoryUsageMeasurement | undefined
  private baselineWaitSettled = false
  private disposed = false
  private finished = false

  constructor(options: NotebookResourceUsageOptions = {}) {
    this.startedAt = (options.now ?? Date.now)()
    this.root = options.root
    this.sampleIntervalMs = options.sampleIntervalMs ?? DEFAULT_SAMPLE_INTERVAL_MS
    this.autoSample = options.autoSample ?? true
    this.platform = options.platform ?? process.platform
    this.now = options.now ?? Date.now
    this.readProcessTable = options.readProcessTable ?? readHostProcessTable
    this.measureDirectory = options.measureDirectory ?? measureDirectoryUsage
    const root = this.root
    this.diskStartPromise = root
      ? withDeadline(
          (signal) => this.measureDirectory(root, signal),
          DISK_MEASUREMENT_TIMEOUT_MS,
          this.baselineController.signal
        )
          .then((measurement) => {
            this.diskStart = measurement
            if (!measurement.complete) this.reasons.add('disk-observation-incomplete')
            return measurement
          })
          .catch(() => {
            this.reasons.add('disk-observation-failed')
            return undefined
          })
      : Promise.resolve(undefined)
  }

  attachProcess(pid: number | undefined): void {
    if (this.rootPid !== undefined || !Number.isSafeInteger(pid) || Number(pid) <= 0) return
    this.rootPid = Number(pid)
    if (!this.autoSample || this.sampleIntervalMs <= 0 || this.disposed) return
    this.scheduleNextSample()
  }

  async ready(): Promise<void> {
    if (this.baselineWaitSettled) return
    this.baselineWaitSettled = true
    if (this.root === undefined) return
    if (await waitAtMost(this.diskStartPromise, DISK_BASELINE_WAIT_MS)) return
    this.reasons.add('disk-baseline-late')
  }

  async sampleNow(): Promise<void> {
    this.samplingStarted = true
    if (this.sampleInFlight) return this.sampleInFlight
    if (this.rootPid === undefined) {
      this.reasons.add('process-not-started')
      return
    }
    this.sampleInFlight = (async () => {
      try {
        const table = await this.readProcessTable(this.platform)
        this.recordSample(table, this.now())
      } catch {
        this.reasons.add('process-sampling-failed')
      } finally {
        this.sampleInFlight = undefined
      }
    })()
    return this.sampleInFlight
  }

  finish(): Promise<NotebookResourceUsage> {
    this.finishPromise ??= this.buildUsage()
    return this.finishPromise
  }

  dispose(): void {
    this.disposed = true
    if (this.timer) {
      clearTimeout(this.timer)
      this.timer = undefined
    }
    this.baselineController.abort()
  }

  private recordSample(table: ResourceProcessTable, at: number): void {
    if (this.rootPid === undefined) return
    const tree = selectProcessTree(table, this.rootPid)
    if (tree.length === 0) {
      // A process that exits between the terminal result and the final sample is normal. Only a
      // tree that was never observed at all makes the Run's process coverage unusable.
      if (this.sampleCount === 0) this.reasons.add('process-tree-not-observed')
      return
    }
    const root = tree.find((entry) => entry.pid === this.rootPid)
    if (root) this.peakRssBytes = Math.max(this.peakRssBytes ?? 0, roundMetric(root.rssBytes))
    const treeRss = tree.reduce((total, entry) => total + entry.rssBytes, 0)
    this.peakProcessTreeRssBytes = Math.max(this.peakProcessTreeRssBytes ?? 0, roundMetric(treeRss))
    this.peakProcessCount = Math.max(this.peakProcessCount ?? 0, tree.length)
    if (this.lastSampleAt !== undefined) {
      const elapsedMs = at - this.lastSampleAt
      if (elapsedMs > 0) {
        let deltaCpuMs = 0
        for (const entry of tree) {
          const previous = this.lastCpuByPid.get(entry.pid)
          if (previous !== undefined) {
            deltaCpuMs += Math.max(0, entry.cpuTimeMs - previous)
          }
        }
        this.cpuTimeMs += deltaCpuMs
        this.peakCpuPercent = Math.max(this.peakCpuPercent ?? 0, (deltaCpuMs / elapsedMs) * 100)
      }
    }
    this.lastCpuByPid = new Map(tree.map((entry) => [entry.pid, entry.cpuTimeMs]))
    this.lastSampleAt = at
    this.sampleCount += 1
  }

  private async buildUsage(): Promise<NotebookResourceUsage> {
    this.finished = true
    await this.ready()
    if (this.timer) {
      clearTimeout(this.timer)
      this.timer = undefined
    }
    if (this.rootPid !== undefined && this.automaticSamplingStarted) {
      await withDeadline(() => this.sampleNow(), FINAL_SAMPLE_TIMEOUT_MS).catch(() => undefined)
    }
    const root = this.root
    const baseline = this.diskStart
    const diskEnd =
      root === undefined || baseline === undefined
        ? undefined
        : await withDeadline(
            (signal) => this.measureDirectory(root, signal),
            DISK_MEASUREMENT_TIMEOUT_MS
          ).catch(() => {
            this.reasons.add('disk-observation-failed')
            return undefined
          })
    if (diskEnd && !diskEnd.complete) this.reasons.add('disk-observation-incomplete')
    if (this.rootPid === undefined) this.reasons.add('process-not-started')
    else if (this.sampleCount === 0) {
      if (!this.samplingStarted) this.reasons.add('process-observation-too-short')
      else if (
        !this.reasons.has('process-sampling-failed') &&
        !this.reasons.has('process-tree-not-observed')
      ) {
        this.reasons.add('process-sampling-failed')
      }
    }

    const diskDeltaBytes =
      baseline && diskEnd ? Math.round(diskEnd.bytes - baseline.bytes) : undefined
    const measured = this.sampleCount > 0 || diskDeltaBytes !== undefined
    const complete =
      measured && this.sampleCount >= 2 && diskDeltaBytes !== undefined && this.reasons.size === 0
    const coverage: NotebookResourceUsage['coverage'] = !measured
      ? 'unavailable'
      : complete
        ? 'complete'
        : 'partial'
    const durationMs = Math.max(0, this.now() - this.startedAt)
    return {
      durationMs,
      sampleCount: this.sampleCount,
      coverage,
      reasons: [...this.reasons],
      ...(this.peakRssBytes !== undefined ? { peakRssBytes: this.peakRssBytes } : {}),
      ...(this.peakProcessTreeRssBytes !== undefined
        ? { peakProcessTreeRssBytes: this.peakProcessTreeRssBytes }
        : {}),
      ...(this.peakCpuPercent !== undefined
        ? { peakCpuPercent: Math.round(this.peakCpuPercent) }
        : {}),
      ...(this.peakProcessCount !== undefined ? { peakProcessCount: this.peakProcessCount } : {}),
      ...(this.sampleCount >= 2 ? { cpuTimeMs: Math.round(this.cpuTimeMs) } : {}),
      ...(diskDeltaBytes !== undefined ? { diskDeltaBytes } : {})
    }
  }

  private scheduleNextSample(): void {
    if (
      !this.autoSample ||
      this.sampleIntervalMs <= 0 ||
      this.disposed ||
      this.finished ||
      this.timer !== undefined
    ) {
      return
    }
    this.timer = setTimeout(() => {
      this.timer = undefined
      this.samplingStarted = true
      this.automaticSamplingStarted = true
      void this.sampleNow().finally(() => this.scheduleNextSample())
    }, this.sampleIntervalMs)
    this.timer.unref?.()
  }
}
