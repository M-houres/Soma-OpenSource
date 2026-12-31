import { spawnSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterAll, describe, expect, it } from 'vitest'

const roots: string[] = []
let executable: string | undefined

const compileHelper = (): string => {
  if (executable) return executable
  const root = mkdtempSync(join(tmpdir(), 'soma-uninstall-helper-'))
  roots.push(root)
  executable = join(root, 'windows-uninstall-helper.exe')
  createRequire(import.meta.url)('../build/compile-windows-uninstall-helper.cjs')(executable, [
    'OPEN_SCIENCE_HELPER_TEST_SEAMS'
  ])
  return executable
}

const hardenDirectory = (path: string): void => {
  const identity = [process.env.USERDOMAIN, process.env.USERNAME].filter(Boolean).join('\\')
  if (!identity) throw new Error('Windows test identity is unavailable.')
  const result = spawnSync(
    'icacls.exe',
    [
      path,
      '/inheritance:r',
      '/grant:r',
      `${identity}:(OI)(CI)F`,
      '*S-1-5-18:(OI)(CI)F',
      '*S-1-5-32-544:(OI)(CI)F'
    ],
    { encoding: 'utf8', windowsHide: true, timeout: 10_000 }
  )
  expect(result.status, result.stderr || result.stdout).toBe(0)
}

const makeRoot = (): string => {
  const root = mkdtempSync(join(tmpdir(), 'soma-uninstall-helper-fixture-'))
  roots.push(root)
  hardenDirectory(root)
  return root
}

const runHelper = (args: string[], env: NodeJS.ProcessEnv = process.env) =>
  spawnSync(compileHelper(), args, {
    encoding: 'utf8',
    env: { ...process.env, ...env },
    windowsHide: true,
    timeout: 30_000
  })

afterAll(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

describe.skipIf(process.platform !== 'win32')('Windows native uninstall helper', () => {
  it('is a no-op when no update presentation storage exists', () => {
    const root = makeRoot()
    const result = runHelper(['update-handoff', '--install-path', join(root, 'install')], {
      OPEN_SCIENCE_HELPER_TEST_APPDATA: root
    })
    expect(result.status, result.stderr || result.stdout).toBe(0)
  })

  it('preserves an active update operation and returns its distinct exit code', () => {
    const root = makeRoot()
    const operationId = randomUUID()
    const install = join(root, 'install')
    const directory = join(root, 'Open-Science', 'UpdateHandoffs', operationId)
    mkdirSync(join(install), { recursive: true })
    mkdirSync(directory, { recursive: true })
    writeFileSync(
      join(directory, 'request.json'),
      JSON.stringify({
        schema: 1,
        operationId,
        parentPid: 2001,
        applicationPath: join(install, 'soma.exe'),
        installerPath: process.execPath
      })
    )
    writeFileSync(join(directory, 'helper.exe'), 'owned fixture')
    const inventory = join(root, 'processes.json')
    writeFileSync(
      inventory,
      JSON.stringify([
        {
          ProcessId: 2001,
          ParentProcessId: 0,
          ExecutablePath: process.execPath
        }
      ])
    )
    const result = runHelper(['update-handoff', '--install-path', install], {
      OPEN_SCIENCE_HELPER_TEST_APPDATA: root,
      OPEN_SCIENCE_HELPER_TEST_PROCESSES: inventory
    })
    expect(result.status).toBe(2)
    expect(result.stdout).toContain('still active')
    expect(existsSync(join(directory, 'request.json'))).toBe(true)
    expect(existsSync(join(directory, 'helper.exe'))).toBe(true)
  })

  it('resolves a legacy --updated handoff only for the exact installation and installer', () => {
    const root = makeRoot()
    const operationId = randomUUID()
    const install = join(root, 'install')
    const installer = join(root, 'pending', 'Soma-4.6.12-win-x64-setup.exe')
    const handoffRoot = join(root, 'Open-Science', 'UpdateHandoffs')
    const directory = join(handoffRoot, operationId)
    mkdirSync(directory, { recursive: true })
    writeFileSync(
      join(directory, 'request.json'),
      JSON.stringify({
        schema: 1,
        operationId,
        parentPid: 2001,
        applicationPath: join(install, 'soma.exe'),
        installerPath: installer
      })
    )
    writeFileSync(join(directory, 'handoff.receipt'), `${operationId}\r\nhandoff\r\n`)
    const resolve = (installPath: string, installerPath: string) =>
      runHelper([
        'resolve-update-operation',
        '--install-path',
        installPath,
        '--installer-path',
        installerPath,
        '--handoff-root',
        handoffRoot
      ])
    const resolved = resolve(install, installer)
    expect(resolved.status, resolved.stderr || resolved.stdout).toBe(0)
    expect(resolved.stdout).toBe(operationId)
    expect(resolve(install, join(root, 'pending', 'other.exe')).stdout).toBe('')
    expect(resolve(join(root, 'other'), installer).stdout).toBe('')
  })

  it('accepts an empty Notebook ownership state without elevation', () => {
    const root = makeRoot()
    const result = runHelper(
      [
        'notebook-sandbox',
        '--sandbox-root',
        join(root, 'resources', 'notebook-network-sandbox', 'windows')
      ],
      {
        LOCALAPPDATA: root,
        OPEN_SCIENCE_CONFIG_ROOT: join(root, 'config'),
        OPEN_SCIENCE_E2E_STORAGE_ROOT: '',
        OPEN_SCIENCE_HELPER_TEST_NOT_ADMIN: '1'
      }
    )
    expect(result.status, result.stderr || result.stdout).toBe(0)
  })

  it('leaves an ordinary runtime directory untouched during cache cleanup', () => {
    const root = makeRoot()
    const profile = join(root, 'profile')
    const runtimeRoot = join(root, 'runtime')
    const configuredTemp = join(root, 'temp')
    const configuredTmp = join(root, 'tmp')
    mkdirSync(join(profile, '.open-science'), { recursive: true })
    mkdirSync(runtimeRoot, { recursive: true })
    mkdirSync(configuredTemp)
    mkdirSync(configuredTmp)
    writeFileSync(
      join(profile, '.open-science', 'settings.json'),
      `${JSON.stringify({ dataRoot: runtimeRoot })}\n`
    )
    writeFileSync(join(runtimeRoot, 'keep.txt'), 'user data')
    const result = runHelper(['runtime-cache'], {
      USERPROFILE: profile,
      TEMP: configuredTemp,
      TMP: configuredTmp,
      PUBLIC: root
    })
    expect(result.status, result.stderr || result.stdout).toBe(0)
    expect(existsSync(join(runtimeRoot, 'keep.txt'))).toBe(true)
  })

  it('creates a native Shell Link shortcut without launching Windows Script Host', () => {
    const root = makeRoot()
    const target = join(root, 'soma.exe')
    const link = join(root, 'Soma.lnk')
    writeFileSync(target, 'fixture')

    const result = runHelper([
      'create-shortcut',
      '--link',
      link,
      '--target',
      target,
      '--working-directory',
      root
    ])
    expect(result.status, result.stderr || result.stdout).toBe(0)
    expect(existsSync(link)).toBe(true)

    const escaped = link.replaceAll("'", "''")
    const verify = spawnSync(
      'powershell.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        `$s=(New-Object -ComObject WScript.Shell).CreateShortcut('${escaped}'); [Console]::Out.Write($s.TargetPath)`
      ],
      { encoding: 'utf8', windowsHide: true, timeout: 30_000 }
    )
    expect(verify.status, verify.stderr || verify.stdout).toBe(0)
    expect(verify.stdout.trim()).toBe(target)
  })
})
