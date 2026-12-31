# Soma 4.6.0

## Highlights

- Fixed first-run research environment preparation when startup registry probes fail. Soma now continues into the real installer and tries both trusted download sources.
- Fixed Windows research environment creation when the user profile or old cache path is longer than the managed runtime path budget.
- Added safe adoption of trusted legacy temporary cache directories instead of repeatedly failing before Python installation.
- Improved Windows compatibility diagnostics and download-time system checks.
- Unified Skill installation state across the marketplace, resource pages, recommendations, and composer entry points.

## Known limitations

- This is an internal unsigned Windows exception release. Windows may show an unknown-publisher or Smart App Control warning.
- On Windows, an R environment still requires a shorter data-root path when the selected path exceeds the Windows environment path budget. Soma now reports that condition instead of remaining stuck in preparation.
