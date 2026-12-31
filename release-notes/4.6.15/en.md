# Soma 4.6.15

- Improves startup speed by reusing the reconciled startup Session catalog for the first Session projection build instead of scanning every Session and historical Artifact a second time, reducing the wait after the window appears.
- Optimizes database startup by running full structural and constraint validation through a dedicated query-only SQLite connection, avoiding Prisma connection overhead while preserving data-safety checks.
- Compacts historical execution snapshots and reclaims free database pages in the background, reducing Session database size and read pressure.
- Adds exponential backoff to compute-cancellation recovery when SQLite is transiently busy.
- Preserves hard links in backups so shared file content is stored once and restored with the original directory semantics.
- Reclaims obsolete Notebook runtime packs and app-managed agent runtimes that are no longer part of the released customer surface.
- Accelerates Windows update occupancy checks by using a lightweight process list with a PowerShell/CIM fallback.
- Raises the minimum client text size and fixes duplicated approval-card copy, narrow Literature layouts, and ambiguous scheduled-task status labels.

## Known limitations

- The Windows installer is still not Authenticode-signed and may show an unknown-publisher warning.
