# Soma 4.6.2

## Highlights

- Fixed publication of the Windows research engine when security software such as 360 Total Security or Kingsoft Antivirus holds runtime files open.
- Windows now retries directory replacement with bounded backoff, then falls back to copying the complete staged runtime while preserving rollback.
- A Soma data root now permits only one desktop client instance, preventing upgrade-era profiles from modifying the same research environment concurrently.
- Analysis package caches that remain corrupt after the first recovery now rebuild the current runtime's disposable cache from the verified environment bundle.
- Retains the Soma 4.6.1 long-path startup and automatic HTTP network recovery fixes.

## Known limitations

- This is an internal unsigned Windows exception release. Windows may show an unknown-publisher or Smart App Control warning.
- Security software that continuously blocks Soma from writing or executing files still requires Soma to be trusted or excluded.
- On Windows, R environments still require a data-root path within the managed Windows path budget.
