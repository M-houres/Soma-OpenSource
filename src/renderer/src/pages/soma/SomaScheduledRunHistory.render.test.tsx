// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { i18next } from '@/i18n'
import type { ScheduledTask } from '../../../../shared/scheduled-tasks'

import { SomaScheduledRunHistory } from './SomaScheduledRunHistory'

let container: HTMLDivElement
let root: Root

const failedTask = (): ScheduledTask => ({
  id: 'task-1',
  name: 'Nightly QTL analysis',
  prompt: 'Run the scheduled QTL analysis.',
  projectId: 'project-1',
  action: 'notebook_script',
  notebookScript: { language: 'python', code: 'print(1)' },
  cadence: 'daily',
  timeOfDay: '02:00',
  enabled: true,
  autoRetry: false,
  consecutiveFailures: 0,
  createdAt: 1,
  updatedAt: 2,
  recentRuns: [
    {
      status: 'failed',
      startedAt: 10,
      completedAt: 20,
      error: 'ValueError: bad input',
      logEvidence: {
        capturedAt: 20,
        stdout: 'analysis started',
        stderr: 'ValueError: bad input',
        traceback: 'Traceback (most recent call last):',
        truncated: true
      }
    }
  ]
})

describe('SomaScheduledRunHistory log evidence', () => {
  beforeEach(async () => {
    await i18next.changeLanguage('zh-Hans')
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(async () => {
    await act(async () => root.unmount())
    container.remove()
    await i18next.changeLanguage('en')
  })

  it('shows captured stdout, stderr, traceback and truncation state', async () => {
    await act(async () => root.render(<SomaScheduledRunHistory task={failedTask()} />))
    const text = container.textContent ?? ''
    expect(text).toContain('日志证据')
    expect(text).toContain('标准输出')
    expect(text).toContain('analysis started')
    expect(text).toContain('标准错误')
    expect(text).toContain('回溯信息')
    expect(text).toContain('Traceback (most recent call last):')
    expect(text).toContain('日志证据已截断。')
  })

  it('names the interaction blocking a waiting run', async () => {
    const task = failedTask()
    task.recentRuns = [
      {
        status: 'blocked',
        blockedReason: 'waiting-for-user',
        startedAt: 10,
        completedAt: 20
      }
    ]
    await act(async () => root.render(<SomaScheduledRunHistory task={task} />))
    const text = container.textContent ?? ''
    expect(text).toContain('需要注意')
    expect(text).toContain('等待你的回复')
  })
})
