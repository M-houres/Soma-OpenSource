# Soma 4.6.5

## Highlights

- Invalid or stale managed-runtime repair targets now produce an actionable invalid-argument response instead of a generic internal-server error.
- Retains the Soma 4.6.4 Python and R security-software provisioning fixes, including the verified-package extraction fallback and safe shared-cache recovery.

## Verification

- Python, R, and Claude Code completed provisioning and execution tests on four Windows 10 x64 machines.
- Coverage includes active 360 and Kingsoft security software, standard and administrator users, clean installs, in-place reinstallation, and explicit R environment repair.
- Python executed with version 3.12.16, R with version 4.4.3, and Claude Code with version 2.1.308.

## Known limitations

- This is an internal unsigned Windows build. Windows may show an unknown-publisher or Smart App Control warning.
- Windows 11 and ARM64 coverage is not part of this release.
