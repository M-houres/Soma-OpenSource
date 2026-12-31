!ifndef SOMA_WINDOWS_UNINSTALL_HELPER_NSH
!define SOMA_WINDOWS_UNINSTALL_HELPER_NSH

# The helper is compiled and signed by the Windows afterSign hook, then embedded in the
# uninstaller. It is not installed as application runtime content.
!macro extractWindowsUninstallHelper
  !ifdef APP_64
    File "${PROJECT_DIR}\out\windows-installer\x64\windows-uninstall-helper.exe"
  !else ifdef APP_ARM64
    File "${PROJECT_DIR}\out\windows-installer\arm64\windows-uninstall-helper.exe"
  !else
    File "${PROJECT_DIR}\out\windows-installer\ia32\windows-uninstall-helper.exe"
  !endif
!macroend

!endif
