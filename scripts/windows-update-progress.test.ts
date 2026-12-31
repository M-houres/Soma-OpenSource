import { execFileSync } from 'node:child_process'
import { resolve } from 'node:path'
import { beforeAll, describe, it } from 'vitest'

describe.skipIf(process.platform !== 'win32')('native Windows update presentation', () => {
  beforeAll(() => {
    execFileSync(process.execPath, [resolve('build/windows-update-progress/build.mjs')], {
      stdio: 'pipe',
      timeout: 120_000
    })
  }, 130_000)
  it.each(['success', 'installer-failure', 'cancel', 'unconfirmed', 'late-ready', 'wrong-receipt'])(
    'runs the real native companion through %s',
    (scenario) => {
      execFileSync(
        process.execPath,
        [resolve('scripts/fixtures/windows-update-progress/run.mjs'), scenario],
        { stdio: 'pipe', timeout: 120_000 }
      )
    },
    130_000
  )
})
