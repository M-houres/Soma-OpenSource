# Soma 4.6.20

- Adds 12 academic-fraud review skills covering image reuse, source-data numerics, GRIM/GRIMMER and statcheck consistency, citation and retraction checks, manuscript integrity, and evidence-bound research review. The catalog now has 1,072 skills across 37 research fields.
- Clarifies skill distribution: 25 core skills are included with the app, while all 1,047 on-demand skills are installed from the signed cloud marketplace. Source libraries are no longer described as locally delivered skills.
- Fixes a shutdown race where background startup work could keep the whole app alive after `/api/shutdown`; the app now exits promptly.
- Hardens Windows uninstall and update handling: uninstall removes updater caches and shortcuts without deleting user data, preserves data nested inside the installation directory, and creates shortcuts through the native helper instead of WScript.
- Removes the WSH/VBScript shortcut fallback and adds company, product, and version metadata to custom Windows helpers to reduce heuristic security-software flags. The installer remains unsigned, so Windows may still show an unknown-publisher warning.

## Known limitations

- The Windows installer is still not Authenticode-signed and may show an unknown-publisher warning.
- No 360 security-software environment was available for a direct false-positive verification.
