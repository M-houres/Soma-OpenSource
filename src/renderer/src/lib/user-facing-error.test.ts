import { describe, expect, it } from 'vitest'

import {
  OPERATION_FAILED_MESSAGE,
  PROJECT_RESOURCES_MISSING_MESSAGE,
  publicError
} from '../../../shared/public-error'
import { presentOperationError, presentUserFacingError } from './user-facing-error'

describe('user-facing errors', () => {
  it('keeps reviewed public-error copy', () => {
    expect(
      presentUserFacingError(
        publicError('project-resources-missing', PROJECT_RESOURCES_MISSING_MESSAGE)
      )
    ).toEqual({ message: PROJECT_RESOURCES_MISSING_MESSAGE })
  })

  it('normalizes legacy resource-lock wording without exposing the raw message', () => {
    expect(
      presentUserFacingError(new Error('Project project-123 has no resources.lock.yaml'))
    ).toEqual({
      message: PROJECT_RESOURCES_MISSING_MESSAGE,
      detail: 'Project project-123 has no resources.lock.yaml'
    })
  })

  it('moves filesystem and stack detail into diagnostics', () => {
    const raw = 'ENOENT: no such file or directory, open C:\\Users\\m\\secret\\run.json'
    expect(presentUserFacingError(new Error(raw))).toEqual({
      message: OPERATION_FAILED_MESSAGE,
      detail: raw
    })
  })

  it('keeps actionable validation copy', () => {
    expect(presentUserFacingError(new Error('Session is still running'))).toEqual({
      message: 'Session is still running'
    })
  })

  it('uses a background-operation summary for internal failures', () => {
    expect(
      presentOperationError(
        new Error('EACCES: permission denied, open /home/user/project/out.zip'),
        'Could not export the package. Try again.'
      )
    ).toEqual({
      message: 'Could not export the package. Try again.',
      detail: 'EACCES: permission denied, open /home/user/project/out.zip'
    })
  })
})
