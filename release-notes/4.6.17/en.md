# Soma 4.6.17

- Windows updates now leave installation-file locks to the native NSIS installer after Soma saves state and stops its runtime, avoiding false “application files are in use” blocks caused by Soma’s own processes.
- In-app Windows updates now run the installer silently. One compact Soma progress card replaces the stacked Soma and NSIS windows.
- Simplified the update card to one primary action, with no diagnostic JSON, duplicate error cards, or raw technical details. Foreground downloads continue directly into restart and installation.
- Redesigned Windows installation into one small card with no folder picker and automatic launch. Manual upgrades no longer ask twice to close Soma.
- Silent installer failures now return to Soma’s card instead of opening a blocking system dialog. Manual uninstall remains one confirmation followed by cleanup.
- Simplified update errors in Settings and shortened the post-update completion notice.

## Known limitations

- The Windows installer is still not Authenticode-signed and may show an unknown-publisher warning.
