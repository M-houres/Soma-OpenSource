# Soma 4.6.18

- Fixes the manual Windows installer card stopping at 99% instead of closing and launching Soma after installation completed.
- Includes the 4.6.17 installation and update cleanup: Windows delegates installation-file locks to NSIS after Soma saves state and stops its runtime, in-app updates keep one Soma progress card instead of stacking a second NSIS window, diagnostic JSON and duplicate error cards are removed, and foreground downloads continue directly into restart and installation.
- Manual installation uses one small card without a folder picker and opens Soma automatically. Silent installer failures return to Soma’s card instead of opening a blocking system dialog.
- Manual uninstall remains one confirmation followed by cleanup. Update errors in Settings and the post-update completion notice are shorter.

## Known limitations

- The Windows installer is still not Authenticode-signed and may show an unknown-publisher warning.
