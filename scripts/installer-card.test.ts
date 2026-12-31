import { execFileSync, spawn } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

import { beforeAll, describe, expect, it } from 'vitest'

const wait = (milliseconds: number): Promise<void> =>
  new Promise((resolveWait) => setTimeout(resolveWait, milliseconds))

describe.skipIf(process.platform !== 'win32')('native Windows installer card', () => {
  beforeAll(() => {
    execFileSync(process.execPath, [resolve('build/installer-ui/build.mjs')], {
      stdio: 'pipe',
      timeout: 120_000
    })
  }, 130_000)

  it('writes finish|launch and exits after the installer reports completion', async () => {
    const root = mkdtempSync(join(tmpdir(), 'soma-card-runtime-'))
    const state = join(root, 'soma-card.state')
    const command = join(root, 'soma-card.cmd')
    const finish = `${command}.finish`
    writeFileSync(state, 'p|1')
    const child = spawn(
      resolve('build/installer-ui/card.exe'),
      [
        '--state',
        state,
        '--cmd',
        command,
        '--logo',
        resolve('build/icon.png'),
        '--dir',
        join(root, 'install'),
        '--parent',
        String(process.pid)
      ],
      { stdio: 'ignore', windowsHide: false }
    )
    try {
      await wait(700)
      expect(child.exitCode).toBeNull()
      writeFileSync(state, 's|done')
      const deadline = Date.now() + 8_000
      while (!existsSync(finish) && Date.now() < deadline) await wait(50)
      expect(existsSync(finish)).toBe(true)
      expect(readFileSync(finish, 'utf16le')).toBe('finish|launch')
      const exitDeadline = Date.now() + 5_000
      while (child.exitCode === null && Date.now() < exitDeadline) await wait(50)
      expect(child.exitCode).toBe(0)
    } finally {
      if (child.exitCode === null) child.kill()
      rmSync(root, { recursive: true, force: true })
    }
  }, 20_000)
})
