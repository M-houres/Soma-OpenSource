## Soma 1.8.0

Soma 1.8.0 fixes a resource-lock failure that could block healthy installations with more than a thousand available Skills, and tightens what internal diagnostic data can appear in normal product surfaces.

### Highlights

- Ordinary research Projects now pin only Soma's core Skills. Enabling an unrelated library Skill no longer makes an existing Project fail its next prompt on another installation.
- Case Projects pin only the resources declared by `case.yaml`. A missing case lock is rebuilt from that declaration instead of falling back to the workstation-wide catalog.
- Resource-lock failures now use reviewed user-facing copy across the main process, preload boundary, and renderer. Project IDs, resource IDs, versions, hashes, and raw errors are kept in a redacted, collapsible diagnostic section.
- Package import, export, download, conversation export, runtime package listing, update, scheduled-task, and literature-deletion surfaces follow the same rule: the headline explains what happened and what to do next; implementation detail stays in diagnostics.
- Remote file browsing and payment-status refresh now use actionable summaries instead of raw paths, host errors, or service exceptions. The original detail remains available in a redacted diagnostic section.
- Unrecognized MCP approvals use a generic external-service title; the resolved tool identity stays in the approval detail rather than becoming the primary action label.
- Third-party and unrecognized tools render as external tools instead of leaking provider-specific class names such as `ToolFetch`, `ToolExecute`, or `Bash`.

### Reliability

- Resource-lock preparation is idempotent and does not rescan or repin the full catalog on every open.
- Synchronous IPC handlers keep their previous result and throw behavior while resource-lock failures return a reviewed public envelope.
- Diagnostics redact home-directory paths, bearer tokens, API keys, passwords, connection-string credentials, and private keys before display or copy.

### Upgrade

- This internal build is unsigned. Download it only from the official Soma site and verify its SHA-256 before installing.
