## Soma 1.4

Soma 1.4 is the first public release: a smaller, faster install with a billing path that can be explained and reconciled from the ledger.

### Highlights

- Points and billing are now auditable end to end: prices keep an append-only version history, every charge records the price version it used, and operations can reconcile balances, usage, top-ups, and refunds from one report.
- Low-balance admission follows the 20-yuan trust threshold. Above it, Soma only requires a positive balance; at or below it, the request reserves an estimate before running.
- Delivered calls settle against actual usage. If usage exceeds the remaining balance, the account can go negative; new calls return 402 until a top-up restores it.
- The installer is about 424 MiB and the installed footprint is about 1,139 MiB. The default Python runtime ships inside the installer, so a first install can create its analysis environment without network access; R and other Python versions are still downloaded on demand.
- Ships 16 research Experts: 3 preinstalled and 13 on demand, selectable in the Expert picker on a fresh install without reaching the online marketplace.
- Scheduled tasks and goal mode are intentionally not part of 1.4. Existing local data is preserved but neither feature is exposed or executed.

### Install

- Download the Windows installer and `SHA256SUMS.txt` from the [official download page](https://soma.restin.top/download.html).
- This build may be unsigned. If Windows shows an unknown-publisher warning, verify the SHA-256 value before installing.

