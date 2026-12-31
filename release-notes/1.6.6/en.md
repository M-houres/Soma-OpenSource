## Soma 1.6.6

Soma 1.6.6 fixes a set of everyday issues and tightens the account and resource pages.

### Highlights

- Fixes cloud catalog refresh: Retry now makes a real network request, clears the warning once the network recovers, and keeps the last usable catalog when it does not.
- Removes the account overview, refund and invoice request entries, and phone-number change from the account center. Terms, privacy, and refund policies now live under Help and support.
- Aligns Specialist cards to equal height, with version, menu, and switch pinned to the same baseline.
- Trims the Skill install confirmation to source, Skill count, size, and estimated time.
- Adds upstream queueing and concurrency control for hosted model requests, reducing timeouts and rate-limit errors at peak load.

### Upgrade

- Existing projects, data, and research history are preserved.
- The installer is still unsigned. Download it from the official site and verify SHA-256 before installing.
