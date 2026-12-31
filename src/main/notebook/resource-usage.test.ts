import { link, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import {
  NotebookResourceUsageSession,
  measureDirectoryUsage,
  selectProcessTree,
  type ResourceProcessEntry,
  type ResourceProcessTable
} from './resource-usage'

const entry = (
  pid: number,
  parentPid: number,
  rssBytes: number,
  cpuTimeMs: number
): ResourceProcessEntry => ({ pid, parentPid, rssBytes, cpuTimeMs })

describe('notebook resource usage', () => {
  it('selects only the root process and its descendants', () => {
    const table: ResourceProcessTable = [
      entry(10, 1, 1, 1),
      entry(11, 10, 2, 2),
      entry(12, 10, 3, 3),
      entry(13, 11, 4, 4),
      entry(99, 1, 5, 5)
    ]

    expect(selectProcessTree(table, 10).map(({ pid }) => pid)).toEqual([10, 11, 12, 13])
    expect(selectProcessTree(table, 404)).toEqual([])
  })

  it('counts hard-linked files once', async () => {
    const root = await mkdtemp(join(tmpdir(), 'soma-resource-usage-'))
    try {
      await mkdir(join(root, 'nested'))
      await writeFile(join(root, 'artifact.bin'), Buffer.alloc(17))
      await link(join(root, 'artifact.bin'), join(root, 'nested', 'same-inode.bin'))
      await writeFile(join(root, 'nested', 'other.bin'), Buffer.alloc(5))

      await expect(measureDirectoryUsage(root)).resolves.toEqual({
        bytes: 22,
        complete: true
      })
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })

  it('records peak RSS, process-tree memory, CPU, disk delta, and duration', async () => {
    let now = 1_000
    let diskCalls = 0
    let processCalls = 0
    const session = new NotebookResourceUsageSession({
      root: '/session',
      autoSample: false,
      now: () => now,
      measureDirectory: async () => {
        diskCalls += 1
        return { bytes: diskCalls === 1 ? 100 : 175, complete: true }
      },
      readProcessTable: async () => {
        processCalls += 1
        return processCalls === 1
          ? [entry(10, 1, 1_000_000, 1_000), entry(11, 10, 2_000_000, 500)]
          : [entry(10, 1, 3_000_000, 4_000), entry(11, 10, 2_000_000, 3_500)]
      }
    })
    try {
      session.attachProcess(10)
      await session.ready()
      now = 2_000
      await session.sampleNow()
      now = 12_000
      await session.sampleNow()

      await expect(session.finish()).resolves.toEqual({
        durationMs: 11_000,
        peakRssBytes: 3_000_000,
        peakProcessTreeRssBytes: 5_000_000,
        peakCpuPercent: 60,
        peakProcessCount: 2,
        cpuTimeMs: 6_000,
        diskDeltaBytes: 75,
        sampleCount: 2,
        coverage: 'complete',
        reasons: []
      })
    } finally {
      session.dispose()
    }
  })

  it('keeps disk and duration facts when process and disk sampling fail', async () => {
    let now = 100
    const session = new NotebookResourceUsageSession({
      root: '/session',
      autoSample: false,
      now: () => now,
      measureDirectory: async () => {
        throw new Error('disk unavailable')
      },
      readProcessTable: async () => {
        throw new Error('process table unavailable')
      }
    })
    try {
      session.attachProcess(10)
      await session.ready()
      now = 250
      await session.sampleNow()

      const usage = await session.finish()
      expect(usage).toMatchObject({
        durationMs: 150,
        sampleCount: 0,
        coverage: 'unavailable',
        reasons: expect.arrayContaining(['process-sampling-failed', 'disk-observation-failed'])
      })
      expect(usage.peakRssBytes).toBeUndefined()
      expect(usage.diskDeltaBytes).toBeUndefined()
    } finally {
      session.dispose()
    }
  })

  it('marks a short Run partial instead of inventing process metrics', async () => {
    let now = 1_000
    const session = new NotebookResourceUsageSession({
      root: '/session',
      autoSample: false,
      now: () => now,
      measureDirectory: async () => ({ bytes: 42, complete: true }),
      readProcessTable: async () => []
    })
    try {
      session.attachProcess(10)
      await session.ready()
      now = 1_500

      const usage = await session.finish()
      expect(usage).toMatchObject({
        durationMs: 500,
        diskDeltaBytes: 0,
        sampleCount: 0,
        coverage: 'partial',
        reasons: ['process-observation-too-short']
      })
      expect(usage.peakProcessTreeRssBytes).toBeUndefined()
    } finally {
      session.dispose()
    }
  })
})
