# Soma 4.6.9

- Cross-disciplinary tasks now show a bounded adjacent-Specialist review scope and state that those Specialists have not yet reviewed or executed work.
- Adds a per-Specialist evaluation ledger that separates prompt contracts, dependency completeness, package loadability, and real model evaluation.
- Specialist publishing now verifies that the private signing key matches the client-trusted public key before building.
- Continues using the signed `v2` Specialist marketplace while preserving `v1` compatibility.

## Known limitations

- The Windows installer is still not Authenticode-signed and may show an unknown-publisher warning.
- Real model evaluations still need an execution environment and benchmark data. The evaluation ledger reports them as `not-run`.
