import { describe, expect, it, vi } from 'vitest'

import { disableWindowsOcclusionTracking } from './windows-occlusion'

const createCommandLine = (existing = '') => {
  const values = new Map<string, string>()
  if (existing) values.set('disable-features', existing)
  return {
    getSwitchValue: vi.fn((name: string) => values.get(name) ?? ''),
    appendSwitch: vi.fn((name: string, value?: string) => {
      values.set(name, value ?? '')
    }),
    removeSwitch: vi.fn((name: string) => {
      values.delete(name)
    })
  }
}

describe('disableWindowsOcclusionTracking', () => {
  it('leaves non-Windows platforms untouched', () => {
    const commandLine = createCommandLine()

    disableWindowsOcclusionTracking('darwin', commandLine)
    disableWindowsOcclusionTracking('linux', commandLine)

    expect(commandLine.appendSwitch).not.toHaveBeenCalled()
    expect(commandLine.removeSwitch).not.toHaveBeenCalled()
  })

  it('preserves existing disabled features when adding the occlusion workaround', () => {
    const commandLine = createCommandLine('UseAngle')

    disableWindowsOcclusionTracking('win32', commandLine)

    expect(commandLine.removeSwitch).toHaveBeenCalledWith('disable-features')
    expect(commandLine.appendSwitch).toHaveBeenCalledWith(
      'disable-features',
      'UseAngle,CalculateNativeWinOcclusion'
    )
  })

  it('does not touch an already-correct switch', () => {
    const commandLine = createCommandLine('CalculateNativeWinOcclusion,UseAngle')

    disableWindowsOcclusionTracking('win32', commandLine)

    expect(commandLine.appendSwitch).not.toHaveBeenCalled()
    expect(commandLine.removeSwitch).not.toHaveBeenCalled()
  })
})
