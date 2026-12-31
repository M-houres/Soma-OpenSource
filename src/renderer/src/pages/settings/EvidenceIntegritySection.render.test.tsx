// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { i18next } from '@/i18n'
import type { EvidenceIntegrityReport } from '../../../../shared/storage'
import { EvidenceIntegritySection } from './EvidenceIntegritySection'

let container: HTMLDivElement
let root: Root

const report = (overrides: Partial<EvidenceIntegrityReport> = {}): EvidenceIntegrityReport => ({
  scannedAt: 1,
  projects: 1,
  canonicalBlobs: 2,
  canonicalBytes: 2048,
  activityEntries: 3,
  healthyLinks: 3,
  issues: [],
  repairableEntries: 0,
  reclaimableBytes: 0,
  truncated: false,
  recentRuns: {
    windowDays: 30,
    scannedRuns: 2,
    incompleteRuns: 0,
    captureFailureRuns: 0,
    budgetExceededRuns: 0,
    reasons: []
  },
  ...overrides
})

const click = async (label: string): Promise<void> => {
  const button = [...container.querySelectorAll('button')].find((candidate) =>
    candidate.textContent?.includes(label)
  )
  if (!button) throw new Error(`Missing button: ${label}`)
  await act(async () => {
    button.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    await Promise.resolve()
  })
}

beforeEach(async () => {
  await i18next.changeLanguage('en')
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
})

describe('EvidenceIntegritySection', () => {
  it('reports healthy links only after the user asks', async () => {
    const inspect = vi.fn(async () => report())
    ;(window as unknown as { api: unknown }).api = {
      storage: { inspectEvidenceIntegrity: inspect }
    }

    act(() => root.render(<EvidenceIntegritySection />))
    expect(container.textContent).not.toContain('Evidence links are healthy.')

    await click('Check evidence')

    expect(inspect).toHaveBeenCalledTimes(1)
    expect(container.textContent).toContain('Evidence links are healthy.')
    expect(container.textContent).toContain('2.0 KB')
  })

  it('offers repair for verified copies and shows the re-link result', async () => {
    const inspect = vi
      .fn()
      .mockResolvedValueOnce(report({ repairableEntries: 2, reclaimableBytes: 1024 }))
      .mockResolvedValueOnce(report())
    const repair = vi.fn(async () => ({
      repairedEntries: 2,
      promotedBlobs: 0,
      reclaimedBytes: 1024,
      skipped: [],
      failed: 0
    }))
    ;(window as unknown as { api: unknown }).api = {
      storage: { inspectEvidenceIntegrity: inspect, repairEvidenceIntegrity: repair }
    }

    act(() => root.render(<EvidenceIntegritySection />))
    await click('Check evidence')
    expect(container.textContent).toContain('full copies instead of links')

    await click('Repair evidence links')

    expect(repair).toHaveBeenCalledTimes(1)
    expect(inspect).toHaveBeenCalledTimes(2)
    expect(container.textContent).toContain('Re-linked')
    expect(container.textContent).toContain('1.0 KB')
  })

  it('asks the user to stop running Notebook work instead of replying with a raw error', async () => {
    const inspect = vi.fn(async () => report({ repairableEntries: 1 }))
    const repair = vi.fn(async () => {
      throw new Error('EVIDENCE_REPAIR_REQUIRES_IDLE: stop running Notebook runs')
    })
    ;(window as unknown as { api: unknown }).api = {
      storage: { inspectEvidenceIntegrity: inspect, repairEvidenceIntegrity: repair }
    }

    act(() => root.render(<EvidenceIntegritySection />))
    await click('Check evidence')
    await click('Repair evidence links')

    expect(container.textContent).toContain('Stop running Notebook runs')
    expect(container.textContent).not.toContain('EVIDENCE_REPAIR_REQUIRES_IDLE')
  })
})
