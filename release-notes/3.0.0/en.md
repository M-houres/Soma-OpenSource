## Soma 3.0.0

Soma 3.0 focuses on the session workspace, the account and support surfaces, and the operational
plumbing behind them. The right-hand workbench matches OpenScience,
Expert packages export cleanly even when a referenced skill is not bundled, and the support entry
points are operator-configurable.

### Workspace

- The right-hand panel only shows open file, source, or tool previews; with no tabs the workbench stays collapsed and leaves the conversation its width.
- Files, Library, and Compute stay in the project tree and open into the same preview workbench.
- Closing the last tab collapses the workbench.
- Preview tabs are scoped to the project and restore with it.

### Account and support

- The Bug report row is no longer part of the account menu.
- The WeChat group entry is always shown in the account menu. Its QR image, group name, and note are configured in the operations console.
- When no QR image is configured, the dialog says so instead of leaving a dead entry; if a configured image fails to load, it offers a retry.

### Experts and packages

- Exporting an Expert no longer fails because a referenced on-demand skill has no local documentation on this machine. The reference is carried into the package as an unresolved dependency instead of blocking the archive.
- Unresolved skills remain visible in the package so the receiving machine can install or resolve them.

### Operations

- `settings:apply` keeps operator-edited WeChat group values instead of overwriting them with the JSON defaults.
- Unbanning an account whose deletion is pending returns a conflict instead of silently cancelling the deletion and restoring the account.

### Upgrade

- This internal build is unsigned. Download it only from the official Soma site and verify its SHA-256 before installing.
- Existing 2.0 projects, sessions, Expert packages, and account data remain compatible with 3.0.
