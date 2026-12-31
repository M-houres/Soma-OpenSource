# Soma 4.6.14

- Fixes complex Soma Agent tasks stopping silently when hidden reasoning consumes the per-request output limit.
- Raises the managed model per-call output ceiling to the gateway's 32K capability while keeping billing based on actual usage.
- Increases the Agent execution segment to 64 model requests and automatically continues one additional segment when tools are making progress.
- Automatically retries reasoning-only output truncation once, then reports an explicit output-limit error instead of an empty completed task.
- Distinguishes output-token limits from Agent turn limits so task status, logs, and notifications show the correct cause.
- Preserves project, session, and case attribution on Soma Agent model requests so usage accounting and scoped budgets remain accurate.
- Fixes a race where pressing Stop immediately after sending a task was ignored before the model request started.

## Known limitations

- The Windows installer is still not Authenticode-signed and may show an unknown-publisher warning.
