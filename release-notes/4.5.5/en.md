## Soma 4.5.5

Soma 4.5.5 focuses on reliable completion of long-running research work and on a cleaner update and notice experience.

### Fixes

- Update results and ordinary action notices now share one top notification stack. On narrow windows they stack vertically instead of overlapping, including file "mention" failures.
- Finalizing very large Artifact runs no longer hits the database's five-second interactive transaction limit. Execution snapshots are validated in bounded batches before the write transaction, so a 110-Version run does not hold the project database connection while hashing hundreds of megabytes.
- Literature full-text index replacement uses the same bounded transaction headroom, avoiding timeouts when one document expands into thousands of chunks.
- Artifact recovery now requires complete Agent provenance and reads only the columns recovery needs. A successful recovery also settles that turn's assistant fragments, so a completed turn no longer keeps a stale error or streaming marker in exports, forks, replay, or the transcript.
- A failed finalization reports the project, session, message, completed stages, and a bounded Version summary instead of an opaque error or a wall of UUIDs.

### Improvements

- Update progress and outcome cards remain readable and actionable at phone widths.
