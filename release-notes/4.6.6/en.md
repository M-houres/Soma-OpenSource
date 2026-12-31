# Soma 4.6.6

## Highlights

- Rebuilds the Windows installer from clean Git source and restores traceability between source, build provenance, and release metadata.
- Stabilizes automatic preparation of the default research engine so unrelated Agent Settings renders do not repeatedly run dependency checks.
- Makes dirty-worktree internal releases opt-in. The internal unsigned finalizer now requires an explicit `--allow-dirty` exception.
- Retains the Soma 4.6.5 managed-runtime fix and the Soma 4.6.4 Python and R security-software compatibility fixes.

## Known limitations

- This is an internal unsigned Windows build. Windows may show an unknown-publisher or Smart App Control warning.
- Windows 11 ARM64 remains experimental. This release does not claim physical ARM64 validation as part of its stable support conclusion.
