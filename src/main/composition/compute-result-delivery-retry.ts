const delay = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms)
  })

type ComputeResultDeliveryRetryOptions = Readonly<{
  recover: () => Promise<void>
  onExhausted: (error: unknown) => Promise<void> | void
  onRetry?: (attempt: number, error: unknown) => void
  retryDelaysMs?: readonly number[]
  sleep?: (ms: number) => Promise<void>
}>

const DEFAULT_RETRY_DELAYS_MS = [750, 2500] as const

/**
 * Retries a failed startup recovery in the background. The caller keeps the initial attempt on the
 * startup critical path, then marks delivery authority ready while these bounded retries run.
 */
const retryComputeResultDelivery = async ({
  recover,
  onExhausted,
  onRetry,
  retryDelaysMs = DEFAULT_RETRY_DELAYS_MS,
  sleep = delay
}: ComputeResultDeliveryRetryOptions): Promise<boolean> => {
  let lastError: unknown
  for (const [index, waitMs] of retryDelaysMs.entries()) {
    try {
      await recover()
      return true
    } catch (error) {
      lastError = error
      onRetry?.(index + 1, error)
      await sleep(waitMs)
    }
  }
  await onExhausted(lastError)
  return false
}

export { retryComputeResultDelivery }
export type { ComputeResultDeliveryRetryOptions }
