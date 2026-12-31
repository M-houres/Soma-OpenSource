import { describe, expect, it } from 'vitest'

import { ApplicationCommandError } from '../../shared/application-command-contract'
import { SESSION_UNAVAILABLE_MESSAGE } from '../../shared/session-availability'
import { preserveSessionSizeLimitCode } from './application-command-errors'

describe('session application command errors', () => {
  it('maps missing Session failures to the stable application error code', async () => {
    await expect(
      preserveSessionSizeLimitCode(async () => {
        throw new Error('Cannot read runtime context for a missing Session.')
      })
    ).rejects.toMatchObject({
      name: 'ApplicationCommandError',
      code: 'session-unavailable',
      message: SESSION_UNAVAILABLE_MESSAGE
    } satisfies Partial<ApplicationCommandError>)
  })
})
