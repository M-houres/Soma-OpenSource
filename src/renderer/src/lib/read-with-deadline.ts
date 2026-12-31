export class ReadDeadlineError extends Error {
  constructor() {
    super('The read did not complete before its deadline.')
    this.name = 'ReadDeadlineError'
  }
}

export type LateReadSettlement<T> =
  | { status: 'fulfilled'; value: T }
  | { status: 'rejected'; reason: unknown }

// This bounds a read's observer, not its underlying transport. Always observe late settlements,
// but never publish them through the expired promise. Callers still own generation invalidation.
export function readWithDeadline<T>(
  read: () => Promise<T>,
  timeoutMs: number,
  onLateSettle?: (settlement: LateReadSettlement<T>) => void
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    let expired = false
    const timer = setTimeout(() => {
      expired = true
      reject(new ReadDeadlineError())
    }, timeoutMs)
    const settleLate = (settlement: LateReadSettlement<T>): void => {
      if (!expired || !onLateSettle) return
      try {
        onLateSettle(settlement)
      } catch {
        // A late observer must never turn into an unhandled rejection.
      }
    }
    try {
      read().then(
        (value) => {
          if (expired) {
            settleLate({ status: 'fulfilled', value })
            return
          }
          clearTimeout(timer)
          resolve(value)
        },
        (error) => {
          if (expired) {
            settleLate({ status: 'rejected', reason: error })
            return
          }
          clearTimeout(timer)
          reject(error)
        }
      )
    } catch (error) {
      clearTimeout(timer)
      reject(error)
    }
  })
}
