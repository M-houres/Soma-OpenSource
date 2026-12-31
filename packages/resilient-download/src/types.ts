export type DownloadPhase = 'downloading' | 'reconnecting'

export type DownloadProgress = {
  phase: DownloadPhase
  transferred: number
  total?: number
  percent?: number
  bytesPerSecond: number
  etaSeconds?: number
  attempt: number
}

export type ResilientDownloadOpts = {
  expectedSha256?: string
  // Lowercase hex SHA-512, matching npm's registry integrity (after decoding its base64 payload).
  // When both checksums are supplied, SHA-512 is verified.
  expectedSha512?: string
  // Exact byte size, normally from a manifest. It is both the short-read target and a hard write
  // ceiling, including response metadata and each streamed chunk. If this and Content-Length are
  // absent, a silently truncated stream cannot be distinguished from a complete unknown-size body.
  expectedSize?: number
  // When set, every final response URL must remain on this origin after fetch follows redirects.
  expectedOrigin?: string
  // Defaults to true for historical callers. Set false when the destination is user data that must
  // never be clobbered by a concurrent writer or a pre-existing file.
  replaceExisting?: boolean
  maxRetries?: number
  stallTimeoutMs?: number
  // Large runtime packs can arrive from HTTP/1.1 origins that close immediately after the body.
  // Undici may assert if that close races asynchronous disk backpressure, so callers can opt into
  // synchronous chunk writes while retaining normal fetch streaming and progress accounting.
  synchronousWrites?: boolean
  signal?: AbortSignal
  onProgress?: (p: DownloadProgress) => void
  fetchImpl?: typeof fetch
}
