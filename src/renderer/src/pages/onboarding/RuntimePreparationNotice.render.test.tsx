// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { RuntimePreparationNotice } from './RuntimePreparationNotice'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let container: HTMLDivElement
let root: Root

beforeEach(() => {
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  document.body.innerHTML = ''
})

const renderNotice = async (
  overrides: Partial<React.ComponentProps<typeof RuntimePreparationNotice>> = {}
): Promise<void> => {
  await act(async () => {
    root.render(
      <RuntimePreparationNotice
        ready={false}
        isPreparing={false}
        autoRetrying={false}
        installProgress={null}
        installError={undefined}
        failureReason={undefined}
        canAutoInstall
        hasBlockingEnvironmentFailure={false}
        onRetry={() => undefined}
        {...overrides}
      />
    )
  })
}

describe('RuntimePreparationNotice', () => {
  it('shows calm percentage progress without exposing installer internals', async () => {
    await renderNotice({
      isPreparing: true,
      installProgress: {
        kind: 'progress',
        installId: 'i',
        phase: 'downloading',
        receivedBytes: 42,
        totalBytes: 100
      }
    })

    expect(container.textContent).toContain('Preparing the research environment… 42%')
    expect(container.textContent).toContain('about 300 MB')
    expect(container.textContent).not.toMatch(/claude|npm|registry|sha512/i)
  })

  it('does not move progress backwards when an install retry restarts the byte count', async () => {
    const progress = (
      receivedBytes: number
    ): React.ComponentProps<typeof RuntimePreparationNotice>['installProgress'] => ({
      kind: 'progress',
      installId: 'i',
      phase: 'downloading',
      receivedBytes,
      totalBytes: 100
    })

    await renderNotice({ isPreparing: true, installProgress: progress(75) })
    expect(container.textContent).toContain('Preparing the research environment… 75%')

    await renderNotice({ isPreparing: true, installProgress: progress(1) })
    expect(container.textContent).toContain('Preparing the research environment… 75%')

    await renderNotice({ isPreparing: true, installProgress: progress(20) })
    expect(container.textContent).toContain('Preparing the research environment… 75%')

    await renderNotice({ isPreparing: false })
    await renderNotice({ isPreparing: true, installProgress: progress(20) })
    expect(container.textContent).toContain('Preparing the research environment… 20%')
  })

  it('offers an explicit retry after a network failure', async () => {
    const onRetry = vi.fn()
    await renderNotice({
      installError: 'technical detail stays in Settings',
      failureReason: 'network',
      onRetry
    })

    expect(container.textContent).toContain('The research environment is not ready yet.')
    expect(container.textContent).toContain('Downloaded parts are kept.')
    const retry = Array.from(container.querySelectorAll('button')).find(
      (button) => button.textContent?.trim() === 'Retry'
    )
    await act(async () => retry?.click())
    expect(onRetry).toHaveBeenCalledOnce()
    expect(container.textContent).not.toContain('technical detail stays in Settings')
  })

  it('announces readiness once preparation transitions to ready', async () => {
    await renderNotice({ isPreparing: true })
    await renderNotice({ ready: true })

    expect(container.textContent).toContain('The research environment is ready.')
  })

  it('keeps background preparation quiet while preserving an actionable failure', async () => {
    await renderNotice({
      noticeMode: 'errors-only',
      isPreparing: true,
      installProgress: {
        kind: 'progress',
        installId: 'i',
        phase: 'downloading',
        receivedBytes: 42,
        totalBytes: 100
      }
    })

    expect(container.querySelector('[data-testid="runtime-preparation-progress"]')).toBeNull()
    expect(container.textContent).not.toContain('Preparing the research environment')

    await renderNotice({ noticeMode: 'errors-only', ready: true })
    expect(container.querySelector('[data-testid="runtime-preparation-ready"]')).toBeNull()
    expect(container.textContent).not.toContain('The research environment is ready.')

    await renderNotice({
      noticeMode: 'errors-only',
      installError: 'technical detail stays in Settings',
      failureReason: 'network'
    })
    expect(container.querySelector('[data-testid="runtime-preparation-failed"]')).not.toBeNull()
    expect(container.textContent).toContain('The research environment is not ready yet.')
    expect(container.textContent).toContain('Downloaded parts are kept.')
  })
})
