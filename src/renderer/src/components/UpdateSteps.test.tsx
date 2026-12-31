// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { UpdateStatus } from '../../../shared/update'
import { updateStepIndex } from './update-step-index'
import { UpdateSteps } from './UpdateSteps'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let container: HTMLDivElement
let root: Root

const status = (extra: Partial<UpdateStatus>): UpdateStatus => ({
  state: 'available',
  current: '0.2.0',
  latest: '0.3.0',
  ...extra
})

beforeEach(() => {
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
})

describe('updateStepIndex', () => {
  it('tracks download, ready, and apply states in order', () => {
    expect(updateStepIndex(status({ state: 'available' }))).toBe(0)
    expect(updateStepIndex(status({ state: 'downloading', progress: 12 }))).toBe(0)
    expect(updateStepIndex(status({ state: 'ready' }))).toBe(1)
    expect(updateStepIndex(status({ state: 'applying' }))).toBe(2)
  })

  it.each(['stopping', 'stopped', 'install-check', 'handoff'] as const)(
    'advances to the install step while recovery is in %s',
    (phase) => {
      expect(
        updateStepIndex(
          status({
            state: 'applying',
            recovery: {
              phase,
              runtime: 'running',
              installation: 'unchanged',
              canCancel: false,
              canRetryInstall: false,
              canRecover: false
            }
          })
        )
      ).toBe(2)
    }
  )

  it('does not skip a step while the installer is still being prepared', () => {
    expect(
      updateStepIndex(
        status({
          state: 'ready',
          recovery: {
            phase: 'preparing',
            runtime: 'running',
            installation: 'unchanged',
            canCancel: true,
            canRetryInstall: false,
            canRecover: false
          }
        })
      )
    ).toBe(1)
  })
})

describe('UpdateSteps', () => {
  it('marks completed steps and the current step', () => {
    act(() => {
      root.render(
        <UpdateSteps
          activeIndex={1}
          labels={['Download', 'Update ready', 'Restart']}
          ariaLabel="Update"
        />
      )
    })

    const steps = [...container.querySelectorAll('li')]
    expect(steps.map((step) => step.textContent)).toEqual(['Download', '2Update ready', '3Restart'])
    expect(steps[0].getAttribute('aria-current')).toBeNull()
    expect(steps[0].querySelector('svg')).not.toBeNull()
    expect(steps[0].textContent).not.toContain('1')
    expect(steps[1].getAttribute('aria-current')).toBe('step')
    expect(steps[2].getAttribute('aria-current')).toBeNull()
  })

  it('exposes the rail as a labelled ordered list', () => {
    act(() => {
      root.render(
        <UpdateSteps
          activeIndex={0}
          labels={['Download', 'Update ready', 'Install']}
          ariaLabel="Update"
        />
      )
    })

    const list = container.querySelector('ol')
    expect(list?.getAttribute('aria-label')).toBe('Update')
    expect(container.querySelectorAll('[aria-current="step"]')).toHaveLength(1)
    expect(container.querySelector('[aria-current="step"]')?.textContent).toBe('1Download')
  })
})
