# Soma 4.6.16

- Fixes scheduled tasks reporting completion while waiting for user answers, permission approval, or plan confirmation. These runs now show "Needs attention" and retain their waiting state; refusals and other abnormal stops enter a failed terminal state.
- Completes the Soma Agent turn-level token ledger with input, output, and cache usage across every model call. Automatic context compaction no longer pollutes user-turn accounting.
- Soma Agent now recovers once when a normal completion produces neither a visible answer nor a tool call, and reports failure only if the recovery is also empty.
- Isolates a corrupt, empty, truncated, or over-limit image without discarding the remaining prompt. Valid images and text continue, while the unreadable attachment remains visibly marked.
- Notebook user stops now wait for process, network, and temporary-file cleanup before committing a terminal state. When Windows file locks prevent deletion, Soma retains cleanup evidence and retries automatically after restart or before the next Notebook command.
- Fixes missing Soma Agent framework attribution and restores the correct runtime framework when legacy Sessions are loaded.
- Keeps Claude Code authentication, rate-limit, and connection failures out of assistant message content.

## Known limitations

- The Windows installer is still not Authenticode-signed and may show an unknown-publisher warning.
