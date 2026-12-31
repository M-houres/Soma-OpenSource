import { describe, expect, it } from 'vitest'

import { windowsExecutableInvocation, windowsExtendedLengthPath } from './windows-process-path'

describe('Windows process paths', () => {
  it('leaves non-Windows paths unchanged', () => {
    expect(windowsExtendedLengthPath('/opt/soma/claude', 'linux')).toBe('/opt/soma/claude')
    expect(windowsExecutableInvocation('/opt/soma/claude', 'linux')).toEqual({
      command: '/opt/soma/claude',
      shell: false
    })
  })

  it('uses the extended-length form for drive and UNC paths', () => {
    expect(windowsExtendedLengthPath('C:\\Users\\Researcher\\claude.exe', 'win32')).toBe(
      '\\\\?\\C:\\Users\\Researcher\\claude.exe'
    )
    expect(windowsExtendedLengthPath('\\\\server\\share\\claude.exe', 'win32')).toBe(
      '\\\\?\\UNC\\server\\share\\claude.exe'
    )
  })

  it('does not double-prefix namespace paths', () => {
    expect(windowsExtendedLengthPath('\\\\?\\C:\\Soma\\claude.exe', 'win32')).toBe(
      '\\\\?\\C:\\Soma\\claude.exe'
    )
    expect(windowsExtendedLengthPath('\\\\.\\pipe\\soma', 'win32')).toBe('\\\\.\\pipe\\soma')
  })

  it('runs native executables directly and batch shims through the shell', () => {
    expect(windowsExecutableInvocation('C:\\Soma\\claude.exe', 'win32')).toEqual({
      command: '\\\\?\\C:\\Soma\\claude.exe',
      shell: false
    })
    expect(windowsExecutableInvocation('C:\\npm\\claude.cmd', 'win32')).toEqual({
      command: '"C:\\npm\\claude.cmd"',
      shell: true
    })
  })

  it('leaves relative command names for normal PATH resolution', () => {
    expect(windowsExtendedLengthPath('claude.exe', 'win32')).toBe('claude.exe')
  })
})
