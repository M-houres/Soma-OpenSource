// Runs independent read-only requests through a bounded worker pool while preserving input order.
export async function mapWithConcurrency<T, Result>(
  items: readonly T[],
  limit: number,
  mapper: (item: T, index: number) => Promise<Result>
): Promise<Result[]> {
  if (items.length === 0) return []
  const concurrency = Math.max(1, Math.min(Math.trunc(limit) || 1, items.length))
  const results = new Array<Result>(items.length)
  let nextIndex = 0
  const workers = Array.from({ length: concurrency }, async () => {
    for (;;) {
      const index = nextIndex++
      if (index >= items.length) return
      results[index] = await mapper(items[index]!, index)
    }
  })
  await Promise.all(workers)
  return results
}
