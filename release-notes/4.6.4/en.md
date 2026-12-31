# Soma 4.6.4

## Highlights

- Fixed the next Windows security-software provisioning failure after Python: an empty `C:\Open-ScienceTmp` shared cache parent could regain broad inherited ACLs, causing R provisioning to reject every cache candidate.
- An empty legacy cache parent is now hardened, ownership-verified, marked, and safely claimed.
- Non-empty parents with untrusted ownership remain rejected, preventing unrelated files from being treated as Soma cache data.
- Retains the Soma 4.6.3 verified-package extraction fallback and the Soma 4.6.2 and 4.6.1 runtime publication, cache recovery, long-path, and network recovery fixes.

## Verification

- Python and R both completed provisioning on a Windows 10 host with 360 and Kingsoft security drivers active; Python and R scripts each executed and printed `42`.
- The complete environment-engine suite passed with 45 test files, 1108 passing tests, and 70 skipped tests.
- Node, Sandbox, and Web TypeScript checks passed.

## Known limitations

- This is an internal unsigned Windows build. Windows may show an unknown-publisher or Smart App Control warning.
