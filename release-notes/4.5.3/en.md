## Soma 4.5.3

Soma 4.5.3 fixes upstream rejections being reported as gateway failures, an update flow that hid its own progress, and inconsistent admission between installing and running Skills or specialists.

### Fixes

- The model gateway no longer folds upstream 4xx rejections (for example an oversized request, a missing model, or failed authentication) into a 502. The original status, error detail, and request ID are preserved. Oversized requests can still trigger automatic context compaction on the client, and expected upstream rejections no longer open the circuit breaker.
- Specialist packages now report an expired candidate, and ask for a fresh preview, when a package validated at preview time fails the live check during installation. They are no longer misreported as not installable. Connector aliases resolve in both directions, so an alias table no longer causes a false missing-connection error.
- Skills and specialists share one admission path: sending a task, installing, and running all apply the same checks. When a check fails, the composer and run card explain the cause and the next step.

### Improvements

- The update entry point reflects the real state: checking, available, downloading, ready to restart, or failed. The opened update card shows the download, prepare, and install-or-restart steps, release notes, and recovery actions instead of a single generic warning.
- A failed download can be retried directly. The collapsed sidebar keeps a compact update entry without a looping attention animation.

### Engineering

- Registered 57 existing files with their module owners and refreshed derived dependency indexes; architecture checks remain acyclic with zero boundary violations.

### Upgrade

- Install over the existing version. This release adds no desktop database migrations.
- This internal build is unsigned. Download it only from the Soma website and verify the SHA-256 before installing.
