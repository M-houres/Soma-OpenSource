export const DRAFT_PERSIST_INTERVAL_MS = 300

export type DraftPersistScheduler = Readonly<{
  setPersist: (persist: () => void) => void
  markDirty: () => void
  flush: () => void
  dispose: () => void
  hasPendingWrite: () => boolean
}>

export const createDraftPersistScheduler = (
  initialPersist: () => void,
  intervalMs = DRAFT_PERSIST_INTERVAL_MS
): DraftPersistScheduler => {
  let persist = initialPersist
  let timer: ReturnType<typeof setTimeout> | undefined
  let dirty = false

  const run = (): void => {
    timer = undefined
    if (!dirty) return
    dirty = false
    persist()
  }

  return {
    setPersist: (nextPersist): void => {
      persist = nextPersist
    },
    markDirty: (): void => {
      dirty = true
      if (timer !== undefined) return
      timer = setTimeout(run, intervalMs)
    },
    flush: (): void => {
      if (timer !== undefined) clearTimeout(timer)
      run()
    },
    dispose: (): void => {
      if (timer !== undefined) clearTimeout(timer)
      timer = undefined
      dirty = false
    },
    hasPendingWrite: (): boolean => timer !== undefined
  }
}
