## Soma 1.6.3

Soma 1.6.3 reorganizes the cloud Skill catalog and fixes several issues in install provenance, data availability, and startup recovery.

### Highlights

- Cloud Skills are reorganized into 44 research groups covering 1,027 Skills. The desktop app ships 25 preinstalled Skills; the rest install when needed. Installed cloud Skills now show their true source instead of appearing as bundled.
- Global search opens the details of a cloud Skill that is not installed yet, including the problems it fits and its inputs and outputs.
- Database source cards describe how a source can actually be used: searchable, downloadable, browser-based, sign-in required, application required, or pending review. They no longer all say "directly accessible".
- If the first startup spends more than 120 seconds checking the database, or a migration runs longer than 300 seconds, Soma now shows a retryable failure instead of waiting indefinitely.
- Fixed a race where an older marketplace response could overwrite a newer one.

### Upgrade

- Existing projects, data, and research history are preserved.
- The installer is still unsigned. Download it from the official site and verify SHA-256 before installing.
