## Soma 1.6.10

Soma 1.6.10 improves the resilience of the hosted resource catalog and continues to refine the update path for Skills, Specialists, and public data sources.

### Highlights

- The desktop now keeps the last resource catalog that passed signature and host-version checks. If the network or operations service is temporarily unavailable, Soma uses that verified copy before falling back to the bundled catalog.
- The local cache is re-verified on every read. Corrupt, tampered, or incompatible cache files are removed automatically.
- Cloud updates for Skill groups, database categories, and database entries remain available; existing projects, data, and research history are preserved.
- Installer acceptance now covers in-place upgrades while running, rollback, legacy database migration, and paths containing Chinese characters or spaces.

### Upgrade

- This internal build is unsigned. Download it only from the official Soma site and verify its SHA-256 before installing.
