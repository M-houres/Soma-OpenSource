## Soma 4.0.3

Soma 4.0.3 adds a safe way to move past a data folder written by a different Soma build and
introduces anonymous startup and update health reporting so failures can be detected in production.

### Recovering from a foreign data folder

- When the database migration record contains steps this build does not recognize, the startup page now offers **Start with a new database**.
- Soma always asks for a second confirmation before changing anything.
- The current database and its WAL, SHM, and journal files are moved together into a timestamped `open-science.foreign-backup-*` folder beside the original; nothing is deleted.
- A `backup-manifest.json` records the reason, time, source folder, names, and sizes of the moved files.
- If any file cannot be moved or the manifest cannot be written, Soma rolls the move back and keeps the original database in place.
- This action is offered only for the unrecognized migration-history case. Other startup failures keep their normal retry or compatibility guidance.

### Startup and update health

- Packaged builds send anonymous receipts when startup reaches ready, when startup ends before ready, and when an in-place update starts or finishes.
- Receipts contain only a random per-install ID, attempt ID, event kind, version, platform, architecture, and a fixed error code. No account, message, path, hostname, IP address, or free-form text is sent.
- If the network is unavailable, receipts stay in a local queue and are delivered on a later launch.
- After an update handoff, the next launch confirms success only when the app actually reaches the new version; an unchanged version is reported as a failed install.

### Upgrade

- Projects, conversations, Expert packages, and account data from 4.0.0, 4.0.1, and 4.0.2 remain usable in 4.0.3.
- This release adds no desktop database migration.
- This internal build is unsigned. Download it only from the Soma website and verify SHA-256 before installing.
