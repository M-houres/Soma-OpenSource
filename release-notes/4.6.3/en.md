# Soma 4.6.3

## Highlights

- Fixed persistent Python and R environment provisioning failures on Windows when security software allows ordinary file writes but blocks micromamba from extracting DLLs.
- When the combined `Can't create *.dll`, `Error when extracting package`, and `incorrect downloads` failure appears, Soma verifies the locked packages and extracts them itself into micromamba's expected cache layout.
- Micromamba then completes the normal offline environment link and interpreter verification, without requiring users to disable 360 Total Security, Kingsoft Antivirus, or another security product.
- Retains the Soma 4.6.2 runtime-copy publication, shared data-root instance guard, package-cache rebuild, and the Soma 4.6.1 long-path and network-recovery fixes.

## Verification

- Windows installer smoke, real Python environment creation, MCP RPC, database migration, restart, and upgrade-profile preservation passed.
- On a Windows 10 machine with 360 and Kingsoft security drivers active, Soma extracted 100 verified conda packages, created a working Python environment, and executed code that printed `42`.
- The complete environment-engine suite passed with 45 test files, 1107 passing tests, and 70 skipped tests.

## Known limitations

- This is an internal unsigned Windows exception release. Windows may show an unknown-publisher or Smart App Control warning.
- Security software that blocks Soma, micromamba, or Node from writing anywhere in the data root still requires Soma to be trusted or excluded.
