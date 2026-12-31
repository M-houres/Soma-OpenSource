import { ApplicationCommandError } from '../../shared/application-command-contract'
import {
  isSessionSizeLimitError,
  SESSION_SIZE_LIMIT_ERROR_CODE
} from '../../shared/session-persistence'
import {
  isMissingSessionError,
  SESSION_UNAVAILABLE_MESSAGE
} from '../../shared/session-availability'

const preserveSessionSizeLimitCode = async <Result>(
  operation: () => Promise<Result>
): Promise<Result> => {
  try {
    return await operation()
  } catch (error) {
    if (isMissingSessionError(error)) {
      throw new ApplicationCommandError('session-unavailable', SESSION_UNAVAILABLE_MESSAGE)
    }
    if (isSessionSizeLimitError(error)) {
      throw new ApplicationCommandError(
        SESSION_SIZE_LIMIT_ERROR_CODE,
        error instanceof Error ? error.message : 'Session exceeds the persistence limit.'
      )
    }
    throw error
  }
}

export { preserveSessionSizeLimitCode }
