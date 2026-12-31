# Soma 4.6.12

- Improves public-database query and download reliability with wider staged timeouts and total budgets for slow APIs such as ChEMBL, cBioPortal, PubMed/Europe PMC, BioMart, UniProt, and OpenAlex, plus one budget-checked retry for timed-out read-only requests.
- Adds a two-minute in-process cache for public read-only queries. Credentialed requests, sensitive query parameters, `no-store` responses, and status polling are never cached.
- Adds bounded concurrency to ChEMBL fixed-offset pagination and large ID joins, cBioPortal multi-study frequency queries, PubMed full-text/ID conversion, and OpenAlex reference hydration while preserving result order and falling back when pagination metadata is inconsistent.
- Reports whether a connector timeout occurred while waiting for response headers or while reading the response body so users and diagnostics can identify the delayed stage.

## Known limitations

- The Windows installer is still not Authenticode-signed and may show an unknown-publisher warning.
