## Soma 4.0.1

Soma 4.0.1 fixes the workspace preview leaking between conversations and hardens preview
restoration after a restart.

### Workspace preview

- Each conversation now stores its own preview tabs and panel expansion state; tabs no longer leak across conversations or delete each other's entries for the same file.
- Opening the same file in two conversations and closing it in one no longer affects the other.
- Switching conversations restores that conversation's own tabs and panel state instead of showing the previous one.
- Startup races are fixed: an older snapshot can no longer overwrite tabs opened while state is loading, and state is restored after crash or restart.
- The packaged backend now uses the current preview-state format; existing data is merged by conversation scope.

### Upgrade

- Projects, conversations, Expert packages, and account data from 4.0.0 remain usable in 4.0.1.
- This internal build is unsigned. Download it only from the Soma website and verify SHA-256 before installing.
