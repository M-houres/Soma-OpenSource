## Soma 1.6.5

Soma 1.6.5 fixes a startup crash on some launcher and automation paths and makes the first download faster.

### Highlights

- Fixes the JavaScript error dialog caused by EPIPE when the terminal output pipe closes.
- Serves the installer from object storage so a new network is no longer limited by the Shanghai origin's upload bandwidth.
- Re-tests the cloud Skill marketplace end to end: group browsing, Skill installation, and the local Installed state.
- Documents the exact Edge blocked-download and Windows unknown-publisher steps.

### Upgrade

- Existing projects, data, and research history are preserved.
- The installer is still unsigned. Download it from the official site and verify SHA-256 before installing.
