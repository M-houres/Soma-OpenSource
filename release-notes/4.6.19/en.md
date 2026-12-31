# Soma 4.6.19

- Fixes model-service 502, connection, and quota failures collapsing into a bare `Internal error`. Soma now shows the real cause and an actionable recovery step.
- Retries released-preauthorization 502, 503, and short rate-limit failures at the managed model gateway, preserves the rate-limit cause and `Retry-After`, and avoids replaying billing-uncertain disconnects.
- Raises the Skills, Notebook, and planning MCP startup window to 60 seconds and tolerates transient readiness-query failures during startup.
- Adds safe error codes to update failures, stops treating resource-load errors as Renderer JavaScript crashes, and treats deleted-Session Plan refresh races as expected cleanup.

## Known limitations

- The Windows installer is still not Authenticode-signed and may show an unknown-publisher warning.
