import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

import { acquireConfigInstanceGuard, configInstancePipeName } from './config-instance-guard'

describe('config instance guard', () => {
  it('is stable for the same config root and distinct for another root', () => {
    expect(configInstancePipeName('C:\\Users\\Researcher\\.open-science')).toBe(
      configInstancePipeName('c:/Users/Researcher/.open-science')
    )
    expect(configInstancePipeName('C:\\One')).not.toBe(configInstancePipeName('C:\\Two'))
  })

  it.each(['darwin', 'linux'] as const)(
    'reports %s as unsupported instead of treating the guard as occupied',
    async (platform) => {
      await expect(
        acquireConfigInstanceGuard({ configRoot: 'C:\\Users\\Researcher\\.soma', platform })
      ).resolves.toEqual({ status: 'unsupported' })
    }
  )

  it.runIf(process.platform === 'win32')(
    'reports acquired and occupied explicitly for a shared config root',
    async () => {
      const configRoot = join(process.env.TEMP ?? process.cwd(), `soma-instance-${Date.now()}`)
      const first = await acquireConfigInstanceGuard({ configRoot })
      expect(first.status).toBe('acquired')
      if (first.status !== 'acquired') throw new Error('expected the first guard to be acquired')
      try {
        await expect(acquireConfigInstanceGuard({ configRoot })).resolves.toEqual({
          status: 'occupied'
        })
      } finally {
        await first.close()
      }
      const replacement = await acquireConfigInstanceGuard({ configRoot })
      expect(replacement.status).toBe('acquired')
      if (replacement.status === 'acquired') await replacement.close()
    }
  )
})
