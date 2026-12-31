## Soma 4.0.2

Soma 4.0.2 fixes the workspace preview panel closing itself right after it opens and makes the
database startup error actionable when a data folder came from a different Soma build.

### Workspace preview

- Expanding the preview panel and then collapsing it no longer lets the tail of the opening animation reopen the panel.
- The panel stays closed after a collapse, including when a conversation or layout snapshot is restored at the same time.
- Dragging the separator during an animation now takes over the size immediately instead of fighting the animation.
- Panel width and expanded state still save per conversation, as introduced in 4.0.1.

### Startup error

- When the database migration record contains steps this build does not recognize, the startup page now says the data folder was written by a different Soma build and that Soma stopped before changing any data.
- The page tells users to copy the whole data folder first, then open the build that created it or restore the pre-switch backup, instead of deleting the database.
- The same guidance is available in all seven bundled UI languages.

### Upgrade

- Projects, conversations, Expert packages, and account data from 4.0.0 and 4.0.1 remain usable in 4.0.2.
- This release adds no database migration.
- This internal build is unsigned. Download it only from the Soma website and verify SHA-256 before installing.
