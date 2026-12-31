// A first launch can collide with antivirus scanning the just-extracted native helper. Keep the
// retry bounded so a genuinely broken vault still reaches recovery instead of delaying forever.
export const NATIVE_SECRET_ATTEMPT_DELAYS_MS = [0, 250, 750, 2_000, 4_000, 8_000] as const

export const sleepSync = (milliseconds: number): void => {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, milliseconds)
}

export const canRetryNativeSecret = (operation: string): boolean =>
  process.platform === 'win32' && (operation === 'protect' || operation === 'unprotect')
