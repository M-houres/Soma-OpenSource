## Soma 1.6.0

Soma 1.6.0 focuses on a smaller installer, accurate catalogs, and a release path that can be audited end to end.

### Highlights

- The Windows installer fell from about 424 MiB to about 275 MiB, and the installed footprint from about 1.16 GiB to about 0.95 GiB. The default Python runtime now downloads on first Notebook use with progress, resume and SHA-256 verification; R and additional Python versions remain on demand.
- The product catalog contains 1,052 indexed capabilities: 578 Soma official Skills (25 preinstalled and 553 available through 19 install packages) and 474 Soma Cloud Skills across 28 research groups. 1,048 are visible in the Skill library. Three Anthropic-proprietary office Skills are quarantined because their upstream license forbids redistribution.
- The Specialist library contains 38 Specialists: 3 preinstalled and 35 available on demand.
- The research resource library contains 248 data sources reached through 37 connectors.
- Generated Skill catalogs, website counts and release metadata are checked against source data. Permission, session-goal and tool-inventory tests were repaired, and the release tree passes TypeScript and ESLint checks.

### Upgrade

- Existing projects and research history are preserved.
- The installer is still unsigned. Download it from the official site and verify SHA-256 before installing.
