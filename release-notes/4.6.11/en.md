# Soma 4.6.11

- Makes delegated-task cancellation and resume responsive by copying projected Skills with bounded concurrency, honoring cancellation, and cleaning up temporary runtime directories.
- Fixes missing-session plan refresh races and returns clear, actionable errors and HTTP status codes in both desktop and web surfaces.
- Improves background-result delivery and recovery, including retry visibility, interrupted Notebook run recovery, BOM-safe JSON previews, and R metadata self-repair.
- Strengthens Skill, Connector, and Specialist safety: Skill details show license and provenance, Specialist packages enforce version gates, marketplace revocation rolls back cleanly, and connector recommendations rank relevant sources higher.
- Makes scheduled tasks default to confirmation instead of full access and clarifies permission and resource availability states.
- Raises the desktop transport frame budget and coalesces tray refreshes to reduce UI stalls under heavy research workloads.

## Known limitations

- The Windows installer is still not Authenticode-signed and may show an unknown-publisher warning.
