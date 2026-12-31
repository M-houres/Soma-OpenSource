!include "FileFunc.nsh"
!include "WinVer.nsh"
!include "${BUILD_RESOURCES_DIR}\windows-install-processes.nsh"
!include "${BUILD_RESOURCES_DIR}\windows-uninstall-helper.nsh"

!define SOMA_MIN_WINDOWS_BUILD 19041

!macro quitWithInstallFailure
  !ifndef BUILD_UNINSTALLER
    # Silent updates are presented by Soma's single progress card. Publish a terminal receipt
    # before exiting so that card never waits for a system dialog or its observation timeout.
    Push "failed"
    Call writeUpdateReceipt
  !endif
  SetErrorLevel 2
  Quit
!macroend

# The NSIS launcher itself is a 32-bit process, while the Electron application and its native
# helpers are x64-only. On Windows 7/8.1, 32-bit Windows, or ARM64 this otherwise surfaces as
# Windows' generic "This app can't run on your PC" message after the user has already downloaded
# the full installer. Fail before extraction with a reason the customer can act on.
!macro somaRequireSupportedWindows
  ${IfNot} ${AtLeastWin10}
    DetailPrint "Soma requires Windows 10 build 19041 or newer, on x64."
    ${IfNot} ${Silent}
      MessageBox MB_OK|MB_ICONSTOP "当前 Windows 版本无法运行 Soma。$\r$\n$\r$\nSoma 当前仅支持 Windows 10 19041 或更高版本、Windows 11 的 64 位 x64 系统（Intel / AMD 处理器）。Windows 7、8 和 8.1 不在支持范围内，安装尚未开始。$\r$\n$\r$\n可在“设置 > 系统 > 关于”中查看版本，升级到受支持的 Windows 系统后再安装。" /SD IDOK
    ${EndIf}
    SetErrorLevel 50
    Quit
  ${EndIf}
  ${IfNot} ${AtLeastBuild} ${SOMA_MIN_WINDOWS_BUILD}
    DetailPrint "Soma requires Windows 10 build ${SOMA_MIN_WINDOWS_BUILD} or newer."
    ${IfNot} ${Silent}
      MessageBox MB_OK|MB_ICONSTOP "当前 Windows 10 版本过低，无法运行 Soma。$\r$\n$\r$\nSoma 当前要求 Windows 10 build 19041（2004）或更高版本，推荐 Windows 11 或 Windows 10 22H2。请先在 Windows Update 中完成系统更新后再安装。" /SD IDOK
    ${EndIf}
    SetErrorLevel 50
    Quit
  ${EndIf}

  # This installer is an x86 process. IsWow64Process2 reports both the process architecture and the
  # real host architecture even when Windows is running the process under WOW64 or Arm emulation.
  # GetNativeSystemInfo is unsuitable here because Microsoft documents that it may expose the
  # emulated processor instead of the Arm64 host.
  StrCpy $R1 "unknown"
  System::Call 'kernel32::GetCurrentProcess()p.R3'
  System::Call 'kernel32::IsWow64Process2(p R3, *i .R4, *i .R5)i.R6'
  ${If} $R6 != 0
    ${If} $R5 == 0x014c
      StrCpy $R1 "x86"
    ${ElseIf} $R5 == 0x01c4
      StrCpy $R1 "arm"
    ${ElseIf} $R5 == 0x8664
      StrCpy $R1 "x64"
    ${ElseIf} $R5 == 0xaa64
      StrCpy $R1 "arm64"
    ${EndIf}
  ${EndIf}
  ${If} $R1 == "unknown"
    ReadEnvStr $R1 "PROCESSOR_ARCHITEW6432"
    ${If} $R1 == ""
      ReadEnvStr $R1 "PROCESSOR_ARCHITECTURE"
    ${EndIf}
    ${If} $R1 == "AMD64"
      StrCpy $R1 "x64"
    ${ElseIf} $R1 == "x86"
      StrCpy $R1 "x86"
    ${ElseIf} $R1 == "ARM"
      StrCpy $R1 "arm"
    ${ElseIf} $R1 == "ARM64"
      StrCpy $R1 "arm64"
    ${EndIf}
  ${EndIf}

  ${If} $R1 == "x86"
    DetailPrint "Soma requires 64-bit Windows; this computer has a 32-bit x86 operating system."
    ${IfNot} ${Silent}
      MessageBox MB_OK|MB_ICONSTOP "当前电脑运行的是 32 位 Windows，无法安装 Soma。$\r$\n$\r$\nSoma 当前只提供 64 位 x64 安装包，需要 Windows 10 19041 或更高版本、Windows 11 的 64 位 x64 系统（Intel / AMD 处理器）。$\r$\n$\r$\n可在“设置 > 系统 > 关于 > 系统类型”中确认是否为 64 位操作系统。" /SD IDOK
    ${EndIf}
    SetErrorLevel 50
    Quit
  ${EndIf}
  ${If} $R1 == "arm64"
    ${IfNot} ${AtLeastBuild} 22000
      DetailPrint "Windows on Arm requires Windows 11 for x64 application emulation."
      ${IfNot} ${Silent}
        MessageBox MB_OK|MB_ICONSTOP "当前 Windows 10 ARM 无法运行 Soma。$\r$\n$\r$\nSoma 的 x64 安装包只能在 Windows 11 ARM64 中通过系统 x64 模拟运行。请升级到 Windows 11，或改用 Intel / AMD 的 64 位电脑。" /SD IDOK
      ${EndIf}
      SetErrorLevel 50
      Quit
    ${EndIf}
    DetailPrint "Windows 11 ARM64 detected; continuing through Windows x64 emulation."
  ${ElseIf} $R1 == "arm"
    DetailPrint "Soma does not support 32-bit Arm Windows."
    ${IfNot} ${Silent}
      MessageBox MB_OK|MB_ICONSTOP "当前电脑使用 32 位 ARM Windows，无法安装 Soma。请改用 Windows 11 ARM64，或使用 Intel / AMD 的 64 位电脑。" /SD IDOK
    ${EndIf}
    SetErrorLevel 50
    Quit
  ${EndIf}
!macroend

# --- Soma installer card ------------------------------------------------------------------------
# The one-click installer normally shows electron-builder's SpiderBanner progress window. Soma
# ships one small card instead: it starts the install, shows one progress bar, and opens Soma
# automatically when finished. NSIS stays the owner of the install and only exchanges two small
# files with the card, so no plugin DLL, COM server, or extra elevation is involved.
#
#   state file  (NSIS -> card, ASCII)      p|<0-100> | s|done | s|error
#   cmd file    (card -> NSIS, UTF-16LE)   install|<path> | cancel
#   finish file (card -> NSIS, UTF-16LE)   finish|launch
#
# UTF-16LE is required for the paths: a Windows profile may contain characters that CP936 cannot
# represent, and FileReadUTF16LE is the only lossless reader NSIS exposes.
!ifndef BUILD_UNINSTALLER
Var somaCardActive
Var somaCardState
Var somaCardCmd
Var somaCardDir
Var somaCardPid
Var somaCardLaunch
!endif

!macro customInstallMode
  # Notebook AppContainer profiles are per-user durable resources. A machine-wide installation
  # cannot safely create, identify, and remove one profile for every Windows account, so keep the
  # uninstaller bound to the current user. The installer itself is one-click and per-user.
  StrCpy $isForceCurrentInstall "1"
!macroend

# electron-builder's default running-app probe launches PowerShell/WMI repeatedly before touching
# the payload. Use native Toolhelp process enumeration instead. Detection and termination stay
# strictly scoped to this installation directory and never fall back to image-name killing.
!macro customCheckAppRunning
  StrCpy $R1 0
  customCheckAppRunning_inventory:
    !insertmacro openScienceInstallProcesses "$INSTDIR" find $R0
    ${if} $R0 == 1
      Goto customCheckAppRunning_done
    ${endif}
    ${if} $R0 != 0
      DetailPrint "Soma could not verify running processes in $INSTDIR."
      ${if} ${Silent}
        !insertmacro quitWithInstallFailure
      ${endif}
      MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "Soma could not verify which running processes belong to this installation, so it did not force-close anything. Close every Soma window, then choose Retry." /SD IDCANCEL IDRETRY customCheckAppRunning_inventory
      Quit
    ${endif}

  # The user already approved the update (or Soma already saved and stopped its runtime).
  # Close only processes whose executable lives in this installation instead of asking again.
  Sleep 350
  !insertmacro openScienceInstallProcesses "$INSTDIR" find $R0
  ${if} $R0 == 1
    Goto customCheckAppRunning_done
  ${endif}

  customCheckAppRunning_close:
  DetailPrint "$(appClosing)"
  !insertmacro openScienceInstallProcesses "$INSTDIR" stop $R0
  Sleep 300
  StrCpy $R1 0
  customCheckAppRunning_retry:
    IntOp $R1 $R1 + 1
    !insertmacro openScienceInstallProcesses "$INSTDIR" find $R0
    ${if} $R0 == 1
      Goto customCheckAppRunning_done
    ${endif}
    ${if} $R0 != 0
      ${if} ${Silent}
        DetailPrint `A Soma process could not be verified or closed in "$INSTDIR". Close Soma and rerun the installer.`
        !insertmacro quitWithInstallFailure
      ${endif}
      MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "Soma could not verify which running processes belong to this installation, so it did not force-close anything. Close every Soma window, then choose Retry." /SD IDCANCEL IDRETRY customCheckAppRunning_inventory
      Quit
    ${endif}
    ${if} $R1 < 3
      Sleep 500
      !insertmacro openScienceInstallProcesses "$INSTDIR" stop $R0
      Goto customCheckAppRunning_retry
    ${endif}
    ${ifNot} ${Silent}
      MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "$(appCannotBeClosed)" /SD IDCANCEL IDRETRY customCheckAppRunning_close
    ${endif}
    Quit

  customCheckAppRunning_done:
!macroend

!macro customUnInstall
  ${ifNot} ${isUpdated}
    # A tray-resident app leaves backend runtimes alive. Stop only processes whose image is inside
    # this installation before cleanup and file removal run.
    !insertmacro openScienceInstallProcesses "$INSTDIR" stop $0
    DetailPrint `Runtime process cleanup before uninstall returned code=$0 for "$INSTDIR".`
    Sleep 500
  ${endif}
  # Keep the cleanup helper inside the uninstaller so retries never depend on a partly removed
  # installation. The native helper replaces one PowerShell launch per cleanup phase.
  InitPluginsDir
  SetOutPath $PLUGINSDIR
  !insertmacro extractWindowsUninstallHelper
  # Updates run the old uninstaller with isUpdated set and must retain the durable profile. Only a
  # real product uninstall removes the AppContainer resources.
  ${ifNot} ${isUpdated}
    # A real uninstall runs `RMDir /r $INSTDIR` right after this hook. Never let it remove
    # research data stored inside the installation tree: check the current and legacy known
    # folder names, then let the native helper resolve every configured dataRoot/config root
    # (including junction aliases) from settings.json. Any helper error fails closed.
    StrCpy $R9 "0"
    ${if} ${FileExists} "$INSTDIR\Soma\*.*"
    ${orIf} ${FileExists} "$INSTDIR\OpenScience\*.*"
    ${orIf} ${FileExists} "$INSTDIR\Open-Science\*.*"
      StrCpy $R9 "1"
    ${endif}
    nsExec::ExecToLog '"$PLUGINSDIR\windows-uninstall-helper.exe" program-data-paths --install-path "$INSTDIR" --output "$PLUGINSDIR\program-data-paths.txt" --max-line-length 1024 --reject-inside'
    Pop $0
    StrCmp $0 "0" somaUninstallDataPathsChecked
    StrCmp $0 "3" somaUninstallDataFound
    DetailPrint `Soma data protection failure code=resolve-configured-data-locations exit=$0 install="$INSTDIR"`
    StrCpy $R9 "1"
    Goto somaUninstallDataPathsChecked
    somaUninstallDataFound:
      StrCpy $R9 "1"
    somaUninstallDataPathsChecked:
    Delete "$PLUGINSDIR\program-data-paths.txt"
    ${if} $R9 == "1"
      DetailPrint `Soma uninstall stopped: data is stored inside or the data location could not be verified for "$INSTDIR". Move the data folder outside the installation, then uninstall again.`
      ${ifNot} ${Silent}
        MessageBox MB_OK|MB_ICONSTOP "Soma stopped the uninstall because data may be stored inside its installation folder:$\r$\n$INSTDIR$\r$\n$\r$\nMove any data folder outside the installation folder, then uninstall Soma again. No data was deleted." /SD IDOK
      ${endif}
      SetErrorLevel 2
      Quit
    ${endif}
    nsExec::ExecToLog '"$PLUGINSDIR\windows-uninstall-helper.exe" update-handoff --install-path "$INSTDIR"'
    Pop $0
    StrCmp $0 "0" updatePresentationCleanupComplete
    DetailPrint `Soma update presentation cleanup failure code=$0`
    ${ifNot} ${Silent}
      MessageBox MB_OK|MB_ICONSTOP "A Soma update may still be active. Finish the update and close its update window, then retry uninstall." /SD IDOK
    ${endif}
    Abort
    updatePresentationCleanupComplete:
    nsExec::ExecToLog '"$PLUGINSDIR\windows-uninstall-helper.exe" notebook-sandbox --sandbox-root "$INSTDIR\resources\notebook-network-sandbox\windows"'
    Pop $0
    StrCmp $0 "0" notebookSandboxCleanupComplete
    DetailPrint `Soma Notebook cleanup failure code=$0 sandboxRoot="$INSTDIR\resources\notebook-network-sandbox\windows"`
    ${ifNot} ${Silent}
      MessageBox MB_OK|MB_ICONSTOP "Soma could not safely remove its owned Notebook isolation resources. The uninstall was stopped so the cleanup can be retried." /SD IDOK
    ${endif}
    Abort
    notebookSandboxCleanupComplete:
  ${endif}
  ${ifNot} ${isUpdated}
    # The updater cache is downloaded application content, not user data. Leaving the previous
    # installer behind makes an uninstall retain roughly 190 MB and can confuse a later fresh
    # install with a stale pending package. Only the real product uninstall clears it.
    RMDir /r "$LOCALAPPDATA\soma-updater"
  ${endif}
  nsExec::ExecToLog '"$PLUGINSDIR\windows-uninstall-helper.exe" runtime-cache'
!macroend

!ifndef BUILD_UNINSTALLER
!define MUI_CUSTOMFUNCTION_ABORT restorePreservedOnAbort
!include "${BUILD_RESOURCES_DIR}\windows-update-handoff.nsh"

Var perMachineInstallDirCache
Var perUserInstallDirCache
Var perMachineDataBackup
Var perUserDataBackup
Var perUserDataBackupBranded
Var perMachineDataBackupBranded
Var perUserDataBackupSoma
Var perMachineDataBackupSoma
Var retryLegacyDataBackup
Var retryBrandedDataBackup
Var retryRegisteredBrandedBackup
Var retrySomaDataBackup
Var retryRegisteredSomaBackup
Var dataProtectionFailed
Var dataRestoreFailed
Var somaProcessCleanupRoot
Var somaProcessCleanupExitCode
Var somaHadPreviousInstallation
Var somaInstallerTempRoot
Var somaInstallerTempOriginalTemp
Var somaInstallerTempOriginalTmp
Var somaShortcutTarget
Var somaShortcutStartMenu
Var somaShortcutDesktop
Var somaShortcutTemp
Var somaShortcutDiagHandle
Var somaShortcutExecCode
Var somaShortcutExecOutput

# Registry values that identify the same Windows directory may differ only in letter case or a
# trailing separator. LogicLib's == comparison is already case-insensitive; trim separators here
# so every later shared-path decision uses one canonical form. Keep drive roots such as C:\ intact.
Function normalizeRegisteredInstallPath
  Exch $R0
  Push $R1

  normalizeRegisteredInstallPath_loop:
    StrLen $R1 $R0
    IntCmp $R1 3 normalizeRegisteredInstallPath_done normalizeRegisteredInstallPath_done
    StrCpy $R1 $R0 1 -1
    StrCmp $R1 "\" normalizeRegisteredInstallPath_trim
    StrCmp $R1 "/" normalizeRegisteredInstallPath_trim normalizeRegisteredInstallPath_done

  normalizeRegisteredInstallPath_trim:
    StrCpy $R0 $R0 -1
    Goto normalizeRegisteredInstallPath_loop

  normalizeRegisteredInstallPath_done:
    Pop $R1
    Exch $R0
FunctionEnd

# Move a data root outside the installation before the OLD uninstaller sees it. A deterministic
# sibling path lets an elevated inner installer or a later retry recover data left by an
# interrupted outer installer without relying on process-local registers.
!macro preserveNamedDataRoot DIR BACKUP SLOT FOLDER
  StrCpy ${BACKUP} ""
  ${if} "${DIR}" != ""
    ClearErrors
    # NSIS GetFullPathName requires the parent to exist. A stale InstallLocation may outlive
    # that directory after a manual move/delete. Resolve lexically with the Windows API so
    # absent data is a no-op, while existing data and interrupted backups still use the guards.
    System::Call 'kernel32::GetFullPathName(t "${DIR}\..", i ${NSIS_MAX_STRLEN}, t .R2, p 0) i.R3'
    ${if} $R3 == 0
    ${orIf} $R3 >= ${NSIS_MAX_STRLEN}
      SetErrors
    ${else}
      # Only a missing parent is harmless. Keep refusing paths whose attributes cannot be read
      # for other reasons (permissions, unavailable drives, invalid paths).
      System::Call 'kernel32::GetFileAttributes(t R2) i.R3 ?e'
      Pop $R4
      ${if} $R3 == -1
      ${andIf} $R4 != 2
      ${andIf} $R4 != 3
        SetErrors
      ${endif}
    ${endif}
    ${if} ${Errors}
      DetailPrint `Soma data protection failure code=parent-path-unresolved path="${DIR}\${FOLDER}"`
      DetailPrint `Could not safely preserve "${DIR}\${FOLDER}"; its parent path could not be resolved.`
      ${ifNot} ${Silent}
        MessageBox MB_OK|MB_ICONSTOP "Soma could not safely protect its data folder before updating.$\r$\nThe existing data was left untouched." /SD IDOK
      ${endif}
      StrCpy $dataProtectionFailed "1"
    ${else}
      StrCpy ${BACKUP} "$R2\.open-science-update-data-${SLOT}"
      ${if} ${FileExists} "${DIR}\${FOLDER}\*.*"
        ${if} ${FileExists} "${BACKUP}\*.*"
          DetailPrint `Soma data protection failure code=backup-already-exists path="${DIR}\${FOLDER}" backup="${BACKUP}"`
          DetailPrint `Could not safely preserve "${DIR}\${FOLDER}" because the backup path already exists: ${BACKUP}`
          ${ifNot} ${Silent}
            MessageBox MB_OK|MB_ICONSTOP "Soma found both the current data folder and an earlier update backup.$\r$\nNo data was changed. Please inspect:$\r$\n${BACKUP}" /SD IDOK
          ${endif}
          StrCpy ${BACKUP} ""
          StrCpy $dataProtectionFailed "1"
        ${else}
          ClearErrors
          Rename "${DIR}\${FOLDER}" "${BACKUP}"
          ${if} ${Errors}
            DetailPrint `Soma data protection failure code=preserve-rename-failed path="${DIR}\${FOLDER}" backup="${BACKUP}"`
            DetailPrint `Could not safely preserve "${DIR}\${FOLDER}"; leaving the existing installation untouched.`
            ${ifNot} ${Silent}
              MessageBox MB_OK|MB_ICONSTOP "Soma could not safely protect its data folder before updating.$\r$\nThe existing data was left untouched." /SD IDOK
            ${endif}
            StrCpy ${BACKUP} ""
            StrCpy $dataProtectionFailed "1"
          ${else}
            DetailPrint `Protected the data folder at: ${BACKUP}`
          ${endif}
        ${endif}
      ${elseif} ${FileExists} "${BACKUP}\*.*"
        # A previous installer exited before it could restore. Adopt that deterministic backup
        # and restore it through the normal post-uninstall path.
        DetailPrint `Found data preserved by an interrupted update at: ${BACKUP}`
      ${else}
        StrCpy ${BACKUP} ""
      ${endif}
    ${endif}
  ${endif}
!macroend

!macro restoreNamedDataRoot DIR BACKUP FOLDER
  ${if} "${DIR}" != ""
  ${andIf} "${BACKUP}" != ""
    ${if} ${FileExists} "${BACKUP}\*.*"
      ${if} ${FileExists} "${DIR}\${FOLDER}\*.*"
        DetailPrint `Soma data protection failure code=restore-destination-exists path="${DIR}\${FOLDER}" backup="${BACKUP}"`
        DetailPrint `The preserved data remains at: ${BACKUP}`
        ${ifNot} ${Silent}
          MessageBox MB_OK|MB_ICONSTOP "Soma could not restore its data folder because the destination already exists.$\r$\nThe preserved data remains at:$\r$\n${BACKUP}" /SD IDOK
        ${endif}
        StrCpy $dataRestoreFailed "1"
      ${else}
        CreateDirectory "${DIR}"
        ClearErrors
        Rename "${BACKUP}" "${DIR}\${FOLDER}"
        ${if} ${Errors}
          DetailPrint `Soma data protection failure code=restore-rename-failed path="${DIR}\${FOLDER}" backup="${BACKUP}"`
          DetailPrint `The preserved data remains at: ${BACKUP}`
          ${ifNot} ${Silent}
            MessageBox MB_OK|MB_ICONSTOP "Soma could not restore its data folder after updating.$\r$\nThe preserved data remains at:$\r$\n${BACKUP}" /SD IDOK
          ${endif}
          StrCpy $dataRestoreFailed "1"
        ${else}
          DetailPrint `Restored the data folder to: ${DIR}\${FOLDER}`
          StrCpy ${BACKUP} ""
        ${endif}
      ${endif}
    ${else}
      # Another installer instance may already have restored the deterministic backup.
      StrCpy ${BACKUP} ""
    ${endif}
  ${endif}
!macroend

!macro preserveNestedDataRoot DIR BACKUP SLOT
  !insertmacro preserveNamedDataRoot ${DIR} ${BACKUP} ${SLOT} OpenScience
  ${if} $dataProtectionFailed == "0"
    !insertmacro preserveNamedDataRoot ${DIR} ${BACKUP}Branded ${SLOT}-branded Open-Science
  ${endif}
  ${if} $dataProtectionFailed == "0"
    !insertmacro preserveNamedDataRoot ${DIR} ${BACKUP}Soma ${SLOT}-soma Soma
  ${endif}
!macroend

!macro restoreNestedDataRoot DIR BACKUP
  !insertmacro restoreNamedDataRoot ${DIR} ${BACKUP} OpenScience
  !insertmacro restoreNamedDataRoot ${DIR} ${BACKUP}Branded Open-Science
  !insertmacro restoreNamedDataRoot ${DIR} ${BACKUP}Soma Soma
!macroend

!macro restoreAllNestedDataRoots
  StrCpy $dataRestoreFailed "0"
  !insertmacro restoreNestedDataRoot $perMachineInstallDirCache $perMachineDataBackup
  !insertmacro restoreNestedDataRoot $perUserInstallDirCache $perUserDataBackup
!macroend

!macro quitIfDataRestoreFailed
  ${if} $dataRestoreFailed != "0"
    !insertmacro quitWithInstallFailure
  ${endif}
!macroend

# Upgrade preflight: preserveNestedDataRoot moves the fixed Soma/OpenScience/Open-Science names.
# Ask the same native resolver used before uninstall whether settings.json still configures an
# existing root inside the installation (a custom folder, config root, or junction alias). Such a
# root has no automatic backup slot here, so refuse the upgrade instead of letting the old
# uninstaller move and delete it. Roots already moved out are absent and therefore not flagged.
!macro rejectUnpreservedNestedDataRoot DIR
  ${if} "${DIR}" != ""
  ${andIf} ${FileExists} "${DIR}\*.*"
    InitPluginsDir
    SetOutPath $PLUGINSDIR
    !insertmacro extractWindowsUninstallHelper
    nsExec::ExecToLog '"$PLUGINSDIR\windows-uninstall-helper.exe" program-data-paths --install-path "${DIR}" --output "$PLUGINSDIR\program-data-paths.txt" --max-line-length 1024 --reject-inside'
    Pop $0
    Delete "$PLUGINSDIR\program-data-paths.txt"
    ${if} $0 == "3"
      DetailPrint `Soma data protection failure code=configured-data-root-inside-install path="${DIR}"`
      ${ifNot} ${Silent}
        MessageBox MB_OK|MB_ICONSTOP "Soma found a data folder configured inside its installation folder:$\r$\n${DIR}$\r$\n$\r$\nMove that data folder outside the installation folder, then run the installer again. Nothing was changed." /SD IDOK
      ${endif}
      StrCpy $dataProtectionFailed "1"
    ${elseif} $0 != "0"
      DetailPrint `Soma data protection failure code=resolve-configured-data-locations exit=$0 stream=installer path="${DIR}"`
      ${ifNot} ${Silent}
        MessageBox MB_OK|MB_ICONSTOP "Soma could not verify its configured data location before updating.$\r$\nThe existing installation and data were left untouched." /SD IDOK
      ${endif}
      StrCpy $dataProtectionFailed "1"
    ${endif}
  ${endif}
!macroend

# Run only after installMode is final. Interactive assisted installers reach this from the
# instfiles-page preflight; silent installs have no page callbacks, so customInit calls it after
# initMultiUser has resolved the command-line/previous-install mode. A distinct HKLM tree must not
# be touched for a current-user install merely because the process already has admin rights.
!macro protectMachineDataRootForSelectedMode
  ${if} $dataProtectionFailed == "0"
  ${andIf} $installMode == "all"
    ${if} $perMachineInstallDirCache == $perUserInstallDirCache
      StrCpy $perMachineDataBackup $perUserDataBackup
      StrCpy $perMachineDataBackupBranded $perUserDataBackupBranded
      StrCpy $perMachineDataBackupSoma $perUserDataBackupSoma
    ${elseif} ${UAC_IsAdmin}
      !insertmacro preserveNestedDataRoot $perMachineInstallDirCache $perMachineDataBackup machine
      !insertmacro rejectUnpreservedNestedDataRoot $perMachineInstallDirCache
    ${elseif} $perMachineInstallDirCache != ""
      # The unelevated assisted outer process stops on the install-mode page while its elevated
      # inner process completes the install. The inner process runs this same protection path.
      DetailPrint `Deferring machine data-folder protection to the elevated installer.`
    ${endif}
  ${endif}
  ${if} $dataProtectionFailed != "0"
    # Undo any earlier successful move before refusing to start either old uninstaller.
    !insertmacro restoreAllNestedDataRoots
    !insertmacro quitWithInstallFailure
  ${endif}
!macroend

# electron-builder already installs an instfiles PRE callback that sanitizes the selected install
# directory. Preserve that callback and chain the final-mode data preflight after it.
!macro customPageAfterChangeDir
  !ifdef MUI_PAGE_CUSTOMFUNCTION_PRE
    !define openScienceOriginalInstFilesPre ${MUI_PAGE_CUSTOMFUNCTION_PRE}
    !undef MUI_PAGE_CUSTOMFUNCTION_PRE
  !endif
  !define MUI_PAGE_CUSTOMFUNCTION_PRE protectNestedDataRootsForInstall
!macroend

# Interactive updates retain the native instfiles page after Electron exits. The normal setup
# finish page would strand --force-run at a second confirmation, so update installs complete it
# automatically. Fresh installations keep the standard finish page and optional Run checkbox.
!macro customFinishPage
  Function openScienceStartInstalledApp
    StrCpy $1 ""
    ${if} ${isUpdated}
      StrCpy $1 "--updated"
      ${if} $updateOperation != ""
        StrCpy $1 "$1 --open-science-update-operation=$updateOperation"
      ${endif}
    ${endif}
    ${StdUtils.ExecShellAsUser} $0 "$launchLink" "open" "$1"
  FunctionEnd

  Function openScienceUpdateFinish
    ${if} ${isUpdated}
      ${if} ${isForceRun}
        Call openScienceStartInstalledApp
      ${endif}
      Abort
    ${endif}
  FunctionEnd

  !ifndef HIDE_RUN_AFTER_FINISH
    !define MUI_FINISHPAGE_RUN
    !define MUI_FINISHPAGE_RUN_FUNCTION openScienceStartInstalledApp
  !endif
  !define MUI_PAGE_CUSTOMFUNCTION_PRE openScienceUpdateFinish
  !insertmacro MUI_PAGE_FINISH
!macroend

!macro somaCardInit
  StrCpy $somaCardActive "0"
  # A silent run (the in-app updater) must never open a window or wait for a click.
  ${if} ${Silent}
  ${orIf} ${isUpdated}
    Goto somaCardInit_end
  ${endif}

  InitPluginsDir
  File /oname=$PLUGINSDIR\soma-card.exe "${BUILD_RESOURCES_DIR}\installer-ui\card.exe"
  File /oname=$PLUGINSDIR\soma-card.png "${BUILD_RESOURCES_DIR}\icon.png"
  StrCpy $somaCardState "$PLUGINSDIR\soma-card.state"
  StrCpy $somaCardCmd "$PLUGINSDIR\soma-card.cmd"
  FileOpen $0 $somaCardState w
  FileWrite $0 "p|-1"
  FileClose $0
  System::Call 'kernel32::GetCurrentProcessId()i.r0'
  StrCpy $somaCardPid $0

  # The card replaces every NSIS surface, so the wizard must never paint behind it.
  SetSilent silent
  Exec '"$PLUGINSDIR\soma-card.exe" --state "$somaCardState" --cmd "$somaCardCmd" --logo "$PLUGINSDIR\soma-card.png" --dir "$INSTDIR" --parent $somaCardPid'
  IfErrors somaCardInit_fallback
  StrCpy $somaCardActive "1"
  Goto somaCardInit_wait

  somaCardInit_wait:
    Sleep 120
    IfFileExists "$somaCardCmd" 0 somaCardInit_check
    FileOpen $0 "$somaCardCmd" r
    FileReadUTF16LE $0 $1
    FileClose $0
    Delete "$somaCardCmd"
    StrCpy $2 $1 8
    ${if} $2 == "install|"
      StrCpy $somaCardDir $1 "" 8
      StrCpy $INSTDIR $somaCardDir
    ${else}
      DetailPrint 'Installation cancelled from the Soma card.'
      Delete "$somaCardState"
      Quit
    ${endif}
    Goto somaCardInit_end

  somaCardInit_check:
    IntOp $3 $3 + 1
    ${if} $3 > 25
      # A card that never appeared (blocked by security software) must not leave a headless
      # installer waiting forever. Abort instead of silently installing without consent.
      FindWindow $0 "SomaInstallerCard" ""
      ${if} $0 == 0
        DetailPrint 'Soma installer card is not running; aborting.'
        Quit
      ${endif}
    ${endif}
    Goto somaCardInit_wait

  somaCardInit_fallback:
    # The card could not start. Fall back to the stock progress window rather than installing
    # without any feedback.
    SetSilent normal
    StrCpy $somaCardActive "0"
  somaCardInit_end:
!macroend

!macro somaCardStart
  ${if} $somaCardActive == "1"
    FileOpen $0 "$somaCardState" w
    FileWrite $0 "p|1"
    FileClose $0
  ${endif}
!macroend

!macro somaCardDone
  ${if} $somaCardActive == "1"
    StrCpy $somaCardActive "0"
    FileOpen $0 "$somaCardState" w
    FileWrite $0 "s|done"
    FileClose $0
    StrCpy $somaCardLaunch "0"
    Delete "$somaCardCmd"
    StrCpy $R9 "0"
    somaCardDone_wait:
      Sleep 100
      IfFileExists "$somaCardCmd.finish" 0 somaCardDone_again
      FileOpen $0 "$somaCardCmd.finish" r
      FileReadUTF16LE $0 $1
      FileClose $0
      Delete "$somaCardCmd.finish"
      StrCpy $2 $1 13
      ${if} $2 == "finish|launch"
        StrCpy $somaCardLaunch "1"
      ${endif}
      Goto somaCardDone_launch
    somaCardDone_again:
      IntOp $R9 $R9 + 1
      ${if} $R9 > 40
        StrCpy $somaCardLaunch "1"
        DetailPrint 'Soma installer card did not acknowledge completion; continuing.'
        Goto somaCardDone_launch
      ${endif}
      Goto somaCardDone_wait
    somaCardDone_launch:
      ${if} $somaCardLaunch == "1"
        DetailPrint "Starting Soma: $INSTDIR\${APP_EXECUTABLE_FILENAME}"
        ExecShell "open" "$INSTDIR\${APP_EXECUTABLE_FILENAME}"
      ${endif}
  ${endif}
!macroend

!macro customInit
  !insertmacro somaRequireSupportedWindows
  Call initializeUpdateReceipts
  # Refuse to start when the temporary drive cannot hold the ~865 MB payload. Extraction happens
  # before any file lands in $INSTDIR, so a full $TEMP leaves a truncated soma.exe plus a failure
  # the user cannot act on. Ask Windows directly: launching PowerShell here added a full process
  # startup to every install, including the common fresh-install path.
  StrCpy $R1 ""
  ${If} $TEMP != ""
    StrCpy $R1 $TEMP 1
    StrCpy $R2 $TEMP 1 1
    ${If} $R2 == ":"
      ${DriveSpace} "$R1:\" "/D=F /S=G" $R2
      ${If} $R2 != ""
      ${AndIf} $R2 < 3
        ${IfNot} ${Silent}
          MessageBox MB_OK|MB_ICONSTOP "Soma 安装需要至少 3 GB 可用空间。当前 $R1: 盘剩余空间不足，安装尚未开始，不会留下装了一半的程序。请清理磁盘后重新运行安装程序。$\r$\n$\r$\nSoma needs at least 3 GB of free space. Drive $R1: is low on space, so nothing was installed." /SD IDOK
        ${EndIf}
        !insertmacro quitWithInstallFailure
      ${EndIf}
    ${EndIf}
  ${EndIf}
  !insertmacro somaCardInit
  # Cache both registered locations before either uninstall pass can delete their registry data.
  # More importantly, move any nested OpenScience data root OUTSIDE the install directory before
  # the first old uninstaller runs. Its /KEEP_APP_DATA flag only protects the normal OS app-data
  # directory; its update algorithm otherwise moves every child of the install directory into a
  # disposable $PLUGINSDIR and deletes it on success.
  StrCpy $perMachineInstallDirCache ""
  StrCpy $perUserInstallDirCache ""
  StrCpy $perMachineDataBackup ""
  StrCpy $perUserDataBackup ""
  StrCpy $perMachineDataBackupSoma ""
  StrCpy $perUserDataBackupSoma ""
  StrCpy $dataProtectionFailed "0"
  StrCpy $dataRestoreFailed "0"
  # The assisted install section elevates silent per-machine upgrades AFTER .onInit.
  # Match that existing decision before any write probe or data move: the outer process
  # must reach UAC, and only its elevated child may protect/replace the old installation.
  !ifndef ONE_CLICK
    ${if} ${Silent}
    ${andIf} $hasPerMachineInstallation == "1"
      ${ifNot} ${UAC_IsAdmin}
        Goto openScienceCustomInit_done
      ${endif}
      # With both HKCU and HKLM registrations, initMultiUser initially chooses CurrentUser,
      # but the silent install section later selects all-users. Preflight that final target.
      !insertmacro setInstallModePerAllUsers
    ${endif}
  !endif
  ReadRegStr $perMachineInstallDirCache HKEY_LOCAL_MACHINE "${INSTALL_REGISTRY_KEY}" InstallLocation
  ReadRegStr $perUserInstallDirCache HKEY_CURRENT_USER "${INSTALL_REGISTRY_KEY}" InstallLocation
  Push $perMachineInstallDirCache
  Call normalizeRegisteredInstallPath
  Pop $perMachineInstallDirCache
  Push $perUserInstallDirCache
  Call normalizeRegisteredInstallPath
  Pop $perUserInstallDirCache

  # A fresh install has no old runtimes to reconcile. Record whether this is an upgrade before the
  # old uninstaller removes the evidence; customInstall uses this to avoid starting PowerShell just
  # to discover that a newly created directory contains no prior processes.
  StrCpy $somaHadPreviousInstallation "0"
  ${if} $perMachineInstallDirCache != ""
  ${orIf} $perUserInstallDirCache != ""
  ${orIf} ${FileExists} "$INSTDIR\${APP_EXECUTABLE_FILENAME}"
  ${orIf} ${FileExists} "$INSTDIR\open-science.exe"
    StrCpy $somaHadPreviousInstallation "1"
  ${endif}
  ${if} $somaHadPreviousInstallation == "1"
    Call prepareInstallerTempOnInstallVolume
  ${endif}

  # Protect HKCU independently of the mode selected during .onInit: the user can still switch to
  # all-users on the assisted install-mode page, so that early mode is not the uninstall verdict.
  # One exception needs a non-destructive write probe: both registry entries may point at the
  # same machine-owned Program Files tree. An unelevated outer process must defer that shared path
  # to the inner installer instead of failing before the user has a chance to approve UAC.
  StrCpy $R8 "1"
  ${if} $perUserInstallDirCache != ""
  ${andIf} $perMachineInstallDirCache == $perUserInstallDirCache
  ${andIfNot} ${UAC_IsAdmin}
    StrCpy $R8 "0"
    StrCpy $R9 ""
    ClearErrors
    GetFullPathName $R2 "$perUserInstallDirCache\.."
    ${ifNot} ${Errors}
      GetTempFileName $R9 "$R2"
      ${ifNot} ${Errors}
        ClearErrors
        Delete "$R9"
        ${ifNot} ${Errors}
          StrCpy $R8 "1"
        ${endif}
      ${endif}
    ${endif}
    ${if} $R8 == "0"
      DetailPrint `Deferring shared data-folder protection to the elevated installer.`
      ClearErrors
    ${endif}
  ${endif}
  ${if} $R8 == "1"
    !insertmacro preserveNestedDataRoot $perUserInstallDirCache $perUserDataBackup per-user
    !insertmacro rejectUnpreservedNestedDataRoot $perUserInstallDirCache
  ${endif}

  ${if} $dataProtectionFailed != "0"
    !insertmacro restoreAllNestedDataRoots
    !insertmacro quitWithInstallFailure
  ${endif}
  # Page callbacks do not run in silent mode. There is no later user choice in that mode, so the
  # installMode selected by initMultiUser is already final and machine protection can run now.
  ${if} ${Silent}
    Call ensureExistingUninstallerIsWritable
    !insertmacro protectMachineDataRootForSelectedMode
    Push "installing"
    Call writeUpdateReceipt
  ${endif}
  !ifndef ONE_CLICK
    openScienceCustomInit_done:
  !endif
  !insertmacro somaCardStart
!macroend

# These callbacks cover cancellation or an installer failure before the post-uninstall hooks run.
# The normal path restores each directory immediately after its matching old-uninstaller pass.
!macro customHeader
  !insertmacro defineUpdateReceiptFunctions

  # The old electron-builder uninstaller protects files by renaming the entire installed tree into
  # its $PLUGINSDIR. If the app is installed on D: while the user's TEMP is on C:, Windows turns
  # every rename into a cross-volume copy of roughly 770 MB. Point the OLD uninstaller's inherited
  # TEMP/TMP at a disposable sibling on the install volume for the short interval of the upgrade.
  # A fresh install has no old tree, so it keeps the normal TEMP path and pays no setup cost.
  Function prepareInstallerTempOnInstallVolume
    Push $R0
    Push $R1
    Push $R2
    Push $R3
    Push $R4
    Push $R5

    StrCpy $somaInstallerTempRoot ""
    StrCpy $somaInstallerTempOriginalTemp ""
    StrCpy $somaInstallerTempOriginalTmp ""
    ${if} $INSTDIR != ""
    ${andIf} $TEMP != ""
      StrCpy $R0 $INSTDIR 1
      StrCpy $R1 $TEMP 1
      StrCmp $R0 $R1 prepareInstallerTempOnInstallVolume_done

      ClearErrors
      GetFullPathName $R2 "$INSTDIR\.."
      ${if} ${Errors}
        StrCpy $R2 "$R0:\"
      ${endif}
      System::Call 'kernel32::GetCurrentProcessId() i.R3'
      StrCpy $R4 "$R2\.soma-installer-temp-$R3"
      ClearErrors
      CreateDirectory "$R4"
      ${if} ${Errors}
        StrCpy $R4 "$R0:\.soma-installer-temp-$R3"
        ClearErrors
        CreateDirectory "$R4"
      ${endif}

      ${ifNot} ${Errors}
        ReadEnvStr $somaInstallerTempOriginalTemp "TEMP"
        ReadEnvStr $somaInstallerTempOriginalTmp "TMP"
        System::Call 'Kernel32::SetEnvironmentVariable(t, t)i ("TEMP", "$R4").rR5'
        ${if} $R5 != 0
          System::Call 'Kernel32::SetEnvironmentVariable(t, t)i ("TMP", "$R4").rR5'
        ${endif}
        ${if} $R5 == 0
          System::Call 'Kernel32::SetEnvironmentVariable(t, t)i ("TEMP", "$somaInstallerTempOriginalTemp")'
          System::Call 'Kernel32::SetEnvironmentVariable(t, t)i ("TMP", "$somaInstallerTempOriginalTmp")'
          RMDir "$R4"
        ${else}
          StrCpy $somaInstallerTempRoot "$R4"
          DetailPrint `Using same-volume installer temp: $somaInstallerTempRoot`
        ${endif}
      ${endif}
    ${endif}

    prepareInstallerTempOnInstallVolume_done:
    Pop $R5
    Pop $R4
    Pop $R3
    Pop $R2
    Pop $R1
    Pop $R0
  FunctionEnd

  Function releaseInstallerTempOnInstallVolume
    Push $R0
    ${if} $somaInstallerTempRoot != ""
      System::Call 'Kernel32::SetEnvironmentVariable(t, t)i ("TEMP", "$somaInstallerTempOriginalTemp")'
      System::Call 'Kernel32::SetEnvironmentVariable(t, t)i ("TMP", "$somaInstallerTempOriginalTmp")'
      ClearErrors
      RMDir /r "$somaInstallerTempRoot"
      StrCpy $somaInstallerTempRoot ""
      StrCpy $somaInstallerTempOriginalTemp ""
      StrCpy $somaInstallerTempOriginalTmp ""
    ${endif}
    Pop $R0
  FunctionEnd

  # NSIS extracts the new uninstaller after the application package. Probe the same write access
  # its File command will request before uninstalling the old app, and again before extraction.
  # Checking only after uninstalling can reject the update with the old executable already gone.
  # A stale locked uninstaller must not turn a silent install into a false success or offer the unsafe
  # Ignore choice. OPEN_EXISTING keeps this check non-destructive; Retry lets the user release a
  # transient lock. Unattended installs stay silent; a user-requested restart must explain failure
  # even though electron-updater starts NSIS with /S and exits before observing the result.
  Function ensureExistingUninstallerIsWritable
    IfFileExists "$INSTDIR\${UNINSTALL_FILENAME}" ensureExistingUninstallerIsWritable_retry ensureExistingUninstallerIsWritable_done

    ensureExistingUninstallerIsWritable_retry:
      System::Call 'kernel32::SetLastError(i 0)'
      System::Call 'kernel32::CreateFile(t "$INSTDIR\${UNINSTALL_FILENAME}", i 0x40000000, i 1, i 0, i 3, i 0x80, i 0) i.rR0 ?e'
      Pop $R1
      StrCmp $R1 0 0 ensureExistingUninstallerIsWritable_failed
      System::Call 'kernel32::CloseHandle(i rR0)'
      Return

    ensureExistingUninstallerIsWritable_failed:
      DetailPrint `Cannot replace the existing uninstaller: "$INSTDIR\${UNINSTALL_FILENAME}". Windows error: $R1.`
      ${if} ${Silent}
        # Soma's update card owns failure presentation. A silent installer must never leave a
        # blocking system dialog stacked on top of it.
        Goto ensureExistingUninstallerIsWritable_cancel
      ${endif}
      ${if} $R1 == 5
        MessageBox MB_OK|MB_ICONEXCLAMATION|MB_SETFOREGROUND "Soma could not finish updating.$\r$\n$\r$\nWindows denied access to:$\r$\n$INSTDIR\${UNINSTALL_FILENAME}$\r$\n$\r$\nClose this notice, then run the official Soma installer as administrator to update this installation.$\r$\n$\r$\nWindows error: $R1" /SD IDOK
      ${elseif} $R1 == 32
      ${orIf} $R1 == 33
        MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION|MB_SETFOREGROUND "Soma could not finish updating.$\r$\n$\r$\nAnother process is using:$\r$\n$INSTDIR\${UNINSTALL_FILENAME}$\r$\n$\r$\nClose the process using this file, then choose Retry. Choose Cancel to stop this update.$\r$\n$\r$\nWindows error: $R1" /SD IDCANCEL IDRETRY ensureExistingUninstallerIsWritable_retry
      ${else}
        MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION|MB_SETFOREGROUND "Soma could not finish updating.$\r$\n$\r$\nWindows could not replace:$\r$\n$INSTDIR\${UNINSTALL_FILENAME}$\r$\n$\r$\nChoose Retry to try again, or Cancel to stop this update. If the problem continues, report the file path and Windows error below.$\r$\n$\r$\nWindows error: $R1" /SD IDCANCEL IDRETRY ensureExistingUninstallerIsWritable_retry
      ${endif}

    ensureExistingUninstallerIsWritable_cancel:
      # customInit may already have moved nested user data outside the old installation.
      !insertmacro restoreAllNestedDataRoots
      !insertmacro quitWithInstallFailure

    ensureExistingUninstallerIsWritable_done:
      Return
  FunctionEnd

  # The assisted installer can still change install mode on its final page, so machine-wide data
  # protection must wait for that page's preflight. A one-click install is always current-user and
  # customInit already protects the only possible data root; defining the unused page callback in
  # that build is a fatal NSIS warning.
  !ifndef ONE_CLICK
    Function protectNestedDataRootsForInstall
      !ifdef openScienceOriginalInstFilesPre
        # An update must replace the registered installation, including a custom directory that
        # does not contain APP_FILENAME. The setup-page sanitizer would append a second directory.
        ${ifNot} ${isUpdated}
          Call ${openScienceOriginalInstFilesPre}
        ${endif}
      !endif
      Call ensureExistingUninstallerIsWritable
      !insertmacro protectMachineDataRootForSelectedMode
      Push "installing"
      Call writeUpdateReceipt
    FunctionEnd
  !endif

  # Older releases can leave their Node backend, micromamba, or sandbox host running from the
  # installation after their uninstaller exits. The native Toolhelp helper below keeps the sweep
  # strictly scoped to processes whose image is inside $INSTDIR.
  # The caller sets $somaProcessCleanupRoot and reads $somaProcessCleanupExitCode.
  Function terminateInstallDirectoryProcesses
    Push $0
    !insertmacro openScienceInstallProcesses "$somaProcessCleanupRoot" stop $0
    ${if} $0 == 0
    ${orIf} $0 == 1
      StrCpy $somaProcessCleanupExitCode "0"
    ${else}
      StrCpy $somaProcessCleanupExitCode "2"
    ${endif}
    Pop $0
  FunctionEnd

  Function launchInstalledApp
    StrCpy $R0 ""
    ${if} ${isUpdated}
      StrCpy $R0 "--updated"
      ${if} $updateOperation != ""
        StrCpy $R0 "$R0 --open-science-update-operation=$updateOperation"
      ${endif}
    ${endif}
    ${ifNot} ${Silent}
    ${orIf} ${isForceRun}
      DetailPrint `Starting Soma: $INSTDIR\${APP_EXECUTABLE_FILENAME} $R0`
      HideWindow
      ExecShell "open" "$INSTDIR\${APP_EXECUTABLE_FILENAME}" "$R0"
    ${endif}
  FunctionEnd

  Function restorePreservedOnAbort
    Call releaseInstallerTempOnInstallVolume
    !insertmacro restoreAllNestedDataRoots
    Push "failed"
    Call writeUpdateReceipt
  FunctionEnd

  Function .onInstFailed
    Call releaseInstallerTempOnInstallVolume
    !insertmacro restoreAllNestedDataRoots
    Push "failed"
    Call writeUpdateReceipt
  FunctionEnd
!macroend

!macro removeRetiredBackendStaging BACKEND
  # Older 1.x installers left a complete backend package inside out/backend. Its node_modules
  # resolves before the current staged root dependencies, so an in-place upgrade could silently
  # load an old Prisma client or @aipoch package. These nested trees were never part of the current
  # backend layout; remove only those retired, app-owned paths.
  ${if} ${FileExists} "${BACKEND}\node_modules\*.*"
    DetailPrint `Removing retired backend dependencies: ${BACKEND}\node_modules`
    RMDir /r "${BACKEND}\node_modules"
  ${endif}
  ${if} ${FileExists} "${BACKEND}\out\*.*"
    DetailPrint `Removing retired nested backend build: ${BACKEND}\out`
    RMDir /r "${BACKEND}\out"
  ${endif}
  ${if} ${FileExists} "${BACKEND}\resources\*.*"
    DetailPrint `Removing retired nested backend resources: ${BACKEND}\resources`
    RMDir /r "${BACKEND}\resources"
  ${endif}
!macroend

!macro somaCreateMissingShortcut LINK DIRECTORY ID
  ${ifNot} ${FileExists} "${LINK}"
    FileWrite $somaShortcutDiagHandle "${ID}_missing=1$\r$\n"
    ClearErrors
    CreateShortCut "${LINK}" "$somaShortcutTarget" "" "$somaShortcutTarget" 0 "" "" "${APP_DESCRIPTION}"
    ${If} ${Errors}
      System::Call 'kernel32::GetLastError() i.R0'
      FileWrite $somaShortcutDiagHandle "${ID}_native_last_error=$R0$\r$\n"
    ${EndIf}
    ${If} ${FileExists} "${LINK}"
      FileWrite $somaShortcutDiagHandle "${ID}_native=1$\r$\n"
    ${Else}
      FileWrite $somaShortcutDiagHandle "${ID}_native=0$\r$\n"
      # Endpoint security on some managed Windows hosts refuses IShellLink::Save directly
      # into a shell folder while allowing an ordinary file to land there. Build the link
      # in TEMP and copy it into place before falling back to Windows Script Host.
      StrCpy $somaShortcutTemp "$TEMP\Soma-${ID}.lnk"
      Delete "$somaShortcutTemp"
      ClearErrors
      CreateShortCut "$somaShortcutTemp" "$somaShortcutTarget" "" "$somaShortcutTarget" 0 "" "" "${APP_DESCRIPTION}"
      ${If} ${Errors}
        System::Call 'kernel32::GetLastError() i.R0'
        FileWrite $somaShortcutDiagHandle "${ID}_temp_last_error=$R0$\r$\n"
      ${EndIf}
      ${If} ${FileExists} "$somaShortcutTemp"
        CopyFiles /SILENT "$somaShortcutTemp" "${DIRECTORY}"
      ${EndIf}
      ${If} ${FileExists} "${LINK}"
        FileWrite $somaShortcutDiagHandle "${ID}_copy=1$\r$\n"
      ${Else}
        FileWrite $somaShortcutDiagHandle "${ID}_copy=0$\r$\n"
      ${EndIf}
    ${EndIf}
  ${Else}
    FileWrite $somaShortcutDiagHandle "${ID}_existing=1$\r$\n"
  ${EndIf}
!macroend

!macro somaCreateShortcutFallback LINK ID
  # Native Shell Link fallback. Some endpoint products reject IShellLink::Save from the NSIS
  # process itself, but allow the extracted helper to write the link. Avoid WSH/VBScript: an
  # unsigned installer launching a script host is a high-signal antivirus false positive.
  InitPluginsDir
  SetOutPath $PLUGINSDIR
  !insertmacro extractWindowsUninstallHelper
  nsExec::ExecToStack '"$PLUGINSDIR\windows-uninstall-helper.exe" create-shortcut --link "${LINK}" --target "$somaShortcutTarget" --working-directory "$INSTDIR"'
  Pop $somaShortcutExecCode
  Pop $somaShortcutExecOutput
  SetOutPath $INSTDIR
  FileWrite $somaShortcutDiagHandle "${ID}_helper_exit=$somaShortcutExecCode$\r$\n"
  ${If} ${FileExists} "${LINK}"
    FileWrite $somaShortcutDiagHandle "${ID}_helper=1$\r$\n"
  ${Else}
    FileWrite $somaShortcutDiagHandle "${ID}_helper=0$\r$\n"
  ${EndIf}
!macroend

!macro customInstall
  # electron-builder's keepShortcuts path only renames an existing link. When an earlier install
  # left the Start-menu or desktop shortcut missing, an update keeps it missing even though the
  # product promises both links. Only recreate a missing link, and stage a fallback because some
  # endpoint-security products reject IShellLink writes from an installer process.
  StrCpy $somaShortcutTarget "$INSTDIR\${APP_EXECUTABLE_FILENAME}"
  FileOpen $somaShortcutDiagHandle "$TEMP\soma-shortcut-diag.log" w
  FileWrite $somaShortcutDiagHandle "installdir=$INSTDIR$\r$\n"
  FileWrite $somaShortcutDiagHandle "appexe=$appExe$\r$\n"
  FileWrite $somaShortcutDiagHandle "target=$somaShortcutTarget$\r$\n"
  FileWrite $somaShortcutDiagHandle "smprograms=$SMPROGRAMS$\r$\n"
  FileWrite $somaShortcutDiagHandle "desktop=$DESKTOP$\r$\n"
  ${If} ${FileExists} "$somaShortcutTarget"
    FileWrite $somaShortcutDiagHandle "target_exists=1$\r$\n"
  ${Else}
    FileWrite $somaShortcutDiagHandle "target_exists=0$\r$\n"
  ${EndIf}

  !ifndef DO_NOT_CREATE_START_MENU_SHORTCUT
    !ifdef MENU_FILENAME
      StrCpy $somaShortcutStartMenu "$SMPROGRAMS\${MENU_FILENAME}\${SHORTCUT_NAME}.lnk"
    !else
      StrCpy $somaShortcutStartMenu "$SMPROGRAMS\${SHORTCUT_NAME}.lnk"
    !endif
    !insertmacro createMenuDirectory
  !else
    StrCpy $somaShortcutStartMenu ""
  !endif
  !ifndef DO_NOT_CREATE_DESKTOP_SHORTCUT
    StrCpy $somaShortcutDesktop "$DESKTOP\${SHORTCUT_NAME}.lnk"
  !else
    StrCpy $somaShortcutDesktop ""
  !endif
  FileWrite $somaShortcutDiagHandle "startmenu=$somaShortcutStartMenu$\r$\n"
  FileWrite $somaShortcutDiagHandle "desktop_link=$somaShortcutDesktop$\r$\n"

  !ifndef DO_NOT_CREATE_START_MENU_SHORTCUT
    !ifdef MENU_FILENAME
      !insertmacro somaCreateMissingShortcut "$somaShortcutStartMenu" "$SMPROGRAMS\${MENU_FILENAME}" "startmenu"
    !else
      !insertmacro somaCreateMissingShortcut "$somaShortcutStartMenu" "$SMPROGRAMS" "startmenu"
    !endif
  !endif
  !ifndef DO_NOT_CREATE_DESKTOP_SHORTCUT
    !insertmacro somaCreateMissingShortcut "$somaShortcutDesktop" "$DESKTOP" "desktop"
  !endif
  !ifndef DO_NOT_CREATE_START_MENU_SHORTCUT
    ${IfNot} ${FileExists} "$somaShortcutStartMenu"
      !insertmacro somaCreateShortcutFallback "$somaShortcutStartMenu" "startmenu"
    ${EndIf}
  !endif
  !ifndef DO_NOT_CREATE_DESKTOP_SHORTCUT
    ${IfNot} ${FileExists} "$somaShortcutDesktop"
      !insertmacro somaCreateShortcutFallback "$somaShortcutDesktop" "desktop"
    ${EndIf}
  !endif
  !ifndef DO_NOT_CREATE_START_MENU_SHORTCUT
    ${If} ${FileExists} "$somaShortcutStartMenu"
      ClearErrors
      WinShell::SetLnkAUMI "$somaShortcutStartMenu" "${APP_ID}"
    ${EndIf}
  !endif
  !ifndef DO_NOT_CREATE_DESKTOP_SHORTCUT
    ${If} ${FileExists} "$somaShortcutDesktop"
      ClearErrors
      WinShell::SetLnkAUMI "$somaShortcutDesktop" "${APP_ID}"
    ${EndIf}
  !endif
  !ifndef DO_NOT_CREATE_START_MENU_SHORTCUT
    ${If} ${FileExists} "$somaShortcutStartMenu"
      FileWrite $somaShortcutDiagHandle "startmenu_final=1$\r$\n"
    ${Else}
      FileWrite $somaShortcutDiagHandle "startmenu_final=0$\r$\n"
    ${EndIf}
  !endif
  !ifndef DO_NOT_CREATE_DESKTOP_SHORTCUT
    ${If} ${FileExists} "$somaShortcutDesktop"
      FileWrite $somaShortcutDiagHandle "desktop_final=1$\r$\n"
    ${Else}
      FileWrite $somaShortcutDiagHandle "desktop_final=0$\r$\n"
    ${EndIf}
  !endif
  FileClose $somaShortcutDiagHandle

  # Publish InstallLocation on the Add/Remove Programs entry: Windows Settings and enterprise
  # inventory read it from ${UNINSTALL_REGISTRY_KEY}, while electron-builder writes the app's own
  # key only.
  WriteRegStr SHELL_CONTEXT "${UNINSTALL_REGISTRY_KEY}" InstallLocation "$INSTDIR"
  # A previous release may have left background children after its uninstaller completed. Remove
  # only those known runtimes before the new app starts, so the upgrade cannot inherit stale code,
  # ports, or runtime locks. A first install has no old tree, so skip the process-wide sweep.
  ${if} $somaHadPreviousInstallation == "1"
    StrCpy $somaProcessCleanupRoot "$INSTDIR"
    Call terminateInstallDirectoryProcesses
  ${endif}
  !insertmacro removeRetiredBackendStaging "$INSTDIR\resources\backend\out\backend"
  # Windows 1.6.2 replaces the loose backend and Node runtime with one backend archive. Remove the
  # retired trees only after the new signed archive is in place, so an upgrade does not keep tens of
  # thousands of obsolete files or let an old runtime win Node's resolution order.
  ${if} ${FileExists} "$INSTDIR\resources\backend\*.*"
    DetailPrint `Removing retired backend tree: $INSTDIR\resources\backend`
    RMDir /r "$INSTDIR\resources\backend"
  ${endif}
  ${if} ${FileExists} "$INSTDIR\resources\node-runtime\*.*"
    DetailPrint `Removing retired Node runtime: $INSTDIR\resources\node-runtime`
    RMDir /r "$INSTDIR\resources\node-runtime"
  ${endif}
  # The CLI and Skill packages now live inside backend.asar and the signed marketplace. Remove the
  # retired loose copies left by earlier 1.x installers so upgrades do not retain duplicate code.
  ${if} ${FileExists} "$INSTDIR\resources\cli\*.*"
    DetailPrint `Removing retired CLI tree: $INSTDIR\resources\cli`
    RMDir /r "$INSTDIR\resources\cli"
  ${endif}
  ${if} ${FileExists} "$INSTDIR\resources\packages\open-science\*.*"
    DetailPrint `Removing retired CLI package: $INSTDIR\resources\packages\open-science`
    RMDir /r "$INSTDIR\resources\packages\open-science"
  ${endif}
  ${if} ${FileExists} "$INSTDIR\resources\skill-packages\*.*"
    DetailPrint `Removing retired packaged Skill archives: $INSTDIR\resources\skill-packages`
    RMDir /r "$INSTDIR\resources\skill-packages"
  ${endif}
  ${if} ${FileExists} "$INSTDIR\resources\skill-packages-normalized\*.*"
    DetailPrint `Removing retired normalized Skill archives: $INSTDIR\resources\skill-packages-normalized`
    RMDir /r "$INSTDIR\resources\skill-packages-normalized"
  ${endif}
  ${if} ${FileExists} "$INSTDIR\resources\cloud-skills\*.*"
    DetailPrint `Removing retired cloud Skill staging: $INSTDIR\resources\cloud-skills`
    RMDir /r "$INSTDIR\resources\cloud-skills"
  ${endif}
  Push "installed"
  Call writeUpdateReceipt
  # The unshipped 1.0.0 candidate used a new NSIS GUID before upgrade identity was preserved.
  # Remove that stale registration after installing under the 0.37.x identity so Programs and
  # Settings cannot show two Soma entries for the same installation.
  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\5606f3d1-6b53-591f-811f-77f2ccd73b14"
  DeleteRegKey HKLM "Software\Microsoft\Windows\CurrentVersion\Uninstall\5606f3d1-6b53-591f-811f-77f2ccd73b14"
  # Restore TEMP before starting the app: a launched backend must never inherit a directory this
  # installer is about to remove. runAfterFinish is disabled in electron-builder.yml, so this is
  # the single launch site for one-click installs.
  !insertmacro somaCardDone
  Call releaseInstallerTempOnInstallVolume
  Call launchInstalledApp
!macroend

# Resilient replacement for handleUninstallResult's default failure handling, installed via
# electron-builder's customUnInstallCheck hooks below. During an in-app update the new installer
# runs the OLD uninstaller and treats any non-zero exit code as fatal ("Failed to uninstall old
# application files. Please try running the installer again.: <code>") — aborting the update.
# The current installer is one-click, but upgrades may still be launched by an older assisted
# installer whose exit code was not normalized (electron-userland/electron-builder#9593). A benign
# trailing error can therefore leak out even when the old version was fully removed. And when the
# code IS real, it is usually a background child still running from the install dir (micromamba
# provisioning, the CLI in Node mode, an agent child) locking files - worth one more attempt after
# a force-kill instead of failing.
# Recovery order (${DIR} = the installation this pass was uninstalling):
#   1. Exit code non-zero but the old executable is already gone -> the uninstall did its job
#      despite the reported code; log and continue installing.
#   2. Files remain -> force-kill processes running from the install dir, wait, and run the old
#      uninstaller once more. Only if it still fails show the original dialog and quit.
# Symbol constraints: handleUninstallResult is parsed BEFORE uninstallOldVersion and
# CHECK_APP_RUNNING declare their globals ($installationDir, $PowerShellPath, ...), and makensis
# treats unknown variables as errors — so this stays self-contained: registers, built-in
# constants, and the literal temp-uninstaller path uninstallOldVersion uses.
!macro preserveRetryDataRoot DIR BACKUP FOLDER
    StrCpy ${BACKUP} ""
    ${if} ${FileExists} "${DIR}\${FOLDER}\*.*"
      ClearErrors
      GetFullPathName $R2 "${DIR}\.."
      GetTempFileName ${BACKUP} "$R2"
      ${ifNot} ${Errors}
        Delete "${BACKUP}"
        ClearErrors
        Rename "${DIR}\${FOLDER}" "${BACKUP}"
      ${endif}
      ${if} ${Errors}
        Delete "${BACKUP}"
        DetailPrint `Could not safely preserve "${DIR}\${FOLDER}"; leaving the existing installation untouched.`
        ${ifNot} ${Silent}
          MessageBox MB_OK|MB_ICONEXCLAMATION "$(uninstallFailed): $R0$\r$\nAny data already preserved for this retry remains at:$\r$\n$retryLegacyDataBackup$\r$\n$retryBrandedDataBackup$\r$\n$retrySomaDataBackup" /SD IDOK
        ${endif}
        !insertmacro restoreAllNestedDataRoots
        !insertmacro quitWithInstallFailure
      ${endif}
    ${endif}

!macroend

!macro restoreRetryDataRoot DIR BACKUP REGISTERED_BACKUP FOLDER
    ${if} ${BACKUP} != ""
      ${if} "${REGISTERED_BACKUP}" != ""
      ${andIf} ${FileExists} "${REGISTERED_BACKUP}\*.*"
        # customInit already holds the authoritative registered data outside the install tree.
        # Do not overwrite either copy if the old process recreated data before it was killed;
        # retain that additional directory at its unique sibling path for manual reconciliation.
        DetailPrint `Additional data created during the update remains at: ${BACKUP}`
        ${ifNot} ${Silent}
          MessageBox MB_OK|MB_ICONEXCLAMATION "Soma found additional data created while closing the previous version.$\r$\nYour original data will be restored; the additional data remains at:$\r$\n${BACKUP}" /SD IDOK
        ${endif}
      ${else}
        # No registered backup exists (recovery can also be used independently). The retry may
        # have removed ${DIR}; recreate only the parent and put the retry-local data back before
        # deciding whether the retry's exit code represents success or failure.
        CreateDirectory "${DIR}"
        ClearErrors
        Rename "${BACKUP}" "${DIR}\${FOLDER}"
        ${if} ${Errors}
          DetailPrint `The preserved data remains at: ${BACKUP}`
          ${ifNot} ${Silent}
            MessageBox MB_OK|MB_ICONSTOP "Soma could not restore its data folder after updating.$\r$\nYour data remains at:$\r$\n${BACKUP}" /SD IDOK
          ${endif}
          !insertmacro restoreAllNestedDataRoots
          !insertmacro quitWithInstallFailure
        ${endif}
        StrCpy ${BACKUP} ""
      ${endif}
    ${endif}
!macroend

!macro uninstallFailureRecoveryAt DIR REGISTERED_BACKUP REGISTERED_BRANDED_BACKUP REGISTERED_SOMA_BACKUP
  ${ifNot} ${FileExists} "${DIR}\${APP_EXECUTABLE_FILENAME}"
    DetailPrint `Old uninstaller exited with $R0 but the previous installation is already removed; continuing.`
  ${else}
    DetailPrint `Old uninstaller exited with $R0; closing leftover app processes and retrying once.`
    # Force-kill anything still running from the install dir, then retry. The native Toolhelp
    # sweep matches full image paths with a trailing-backslash boundary so a sibling directory can
    # never match. When inventory cannot be verified there is deliberately no image-name fallback:
    # `taskkill /IM soma.exe` would also terminate another Soma installation, the portable copy, or
    # a shared micromamba. Report the blocked path and let the retry verdict fail closed instead.
    # $0 keeps the uninstaller arguments (/currentuser etc.) — the cleanup function preserves it.
    StrCpy $somaProcessCleanupRoot "${DIR}"
    Call terminateInstallDirectoryProcesses
    StrCpy $R1 "$somaProcessCleanupExitCode"
    # Any non-zero code means the native inventory could not verify or close this installation.
    ${if} $R1 != 0
      DetailPrint `Path-scoped process cleanup could not run (code=$R1); image-name kills are disabled.`
      ${ifNot} ${Silent}
        MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "Soma could not verify which running processes belong to this installation, so it did not force-close anything. Close every Soma window, then choose Retry." /SD IDCANCEL
        Pop $R2
        ${if} $R2 == IDRETRY
          StrCpy $somaProcessCleanupRoot "${DIR}"
          Call terminateInstallDirectoryProcesses
          StrCpy $R1 "$somaProcessCleanupExitCode"
        ${endif}
      ${endif}
    ${endif}
    ClearErrors
    Sleep 1000
    # A custom data root may live inside the installation itself (the issue reporter uses
    # <install>\OpenScience). The updated uninstaller moves EVERY child of ${DIR} into its
    # disposable $PLUGINSDIR, so making that move reliable without protecting the data root
    # would turn an update failure into silent data loss. Move the directory to a unique sibling
    # on the same volume before retrying, then restore it regardless of the retry's exit code.
    # A failed preserve leaves the original directory in place and aborts before the retry.
    !insertmacro preserveRetryDataRoot ${DIR} $retryLegacyDataBackup OpenScience
    !insertmacro preserveRetryDataRoot ${DIR} $retryBrandedDataBackup Open-Science
    !insertmacro preserveRetryDataRoot ${DIR} $retrySomaDataBackup Soma

    # During an update, electron-builder's old uninstaller moves every installed file into its
    # $PLUGINSDIR before deleting the old tree. Windows cannot atomically rename across volumes:
    # for a custom D: install and the usual C: TEMP this becomes a slow, failure-prone copy of the
    # whole installation. Give only the recovery child a unique temp directory beside the old
    # install so its plugin directory stays on the same volume. If that directory cannot be
    # created, retain the existing default-TEMP retry rather than turning recovery setup into a
    # new fatal path. $R3/$R4 preserve this installer's environment across the child process.
    StrCpy $R5 ""
    ClearErrors
    GetFullPathName $R2 "${DIR}\.."
    GetTempFileName $R5 "$R2"
    ${ifNot} ${Errors}
      Delete "$R5"
      ClearErrors
      CreateDirectory "$R5"
    ${endif}
    ${ifNot} ${Errors}
      ReadEnvStr $R3 "TEMP"
      ReadEnvStr $R4 "TMP"
      System::Call 'Kernel32::SetEnvironmentVariable(t, t)i ("TEMP", "$R5").rR6'
      ${if} $R6 != 0
        System::Call 'Kernel32::SetEnvironmentVariable(t, t)i ("TMP", "$R5").rR6'
      ${endif}
      ${if} $R6 == 0
        # A partial environment update must not leak into the rest of the new installer.
        System::Call 'Kernel32::SetEnvironmentVariable(t, t)i ("TEMP", "$R3").rR6'
        System::Call 'Kernel32::SetEnvironmentVariable(t, t)i ("TMP", "$R4").rR6'
        RMDir /r "$R5"
        StrCpy $R5 ""
      ${endif}
    ${else}
      StrCpy $R5 ""
    ${endif}

    ExecWait '"$PLUGINSDIR\old-uninstaller.exe" /S /KEEP_APP_DATA $0 _?=${DIR}' $R0
    ${if} $R5 != ""
      System::Call 'Kernel32::SetEnvironmentVariable(t, t)i ("TEMP", "$R3").rR6'
      System::Call 'Kernel32::SetEnvironmentVariable(t, t)i ("TMP", "$R4").rR6'
      RMDir /r "$R5"
      ClearErrors
    ${endif}
    !insertmacro restoreRetryDataRoot ${DIR} $retryLegacyDataBackup ${REGISTERED_BACKUP} OpenScience
    !insertmacro restoreRetryDataRoot ${DIR} $retryBrandedDataBackup ${REGISTERED_BRANDED_BACKUP} Open-Science
    !insertmacro restoreRetryDataRoot ${DIR} $retrySomaDataBackup ${REGISTERED_SOMA_BACKUP} Soma
    ${if} $R0 != 0
      ${ifNot} ${FileExists} "${DIR}\${APP_EXECUTABLE_FILENAME}"
        DetailPrint `Retry exited with $R0 but the previous installation is already removed; continuing.`
      ${else}
        ${ifNot} ${Silent}
          MessageBox MB_OK|MB_ICONEXCLAMATION "$(uninstallFailed): $R0" /SD IDOK
        ${endif}
        DetailPrint `Uninstall was not successful. Uninstaller error code: $R0.`
        !insertmacro restoreAllNestedDataRoots
        !insertmacro quitWithInstallFailure
      ${endif}
    ${endif}
  ${endif}
!macroend

!macro customUnInstallCheck
  # SHELL_CONTEXT resolves from the FINAL install-mode page selection, not the mode seen by
  # customInit. Keep registered data outside the install tree through any non-zero-exit recovery:
  # a live old process can recreate OpenScience, and restoring first would make the recovery path
  # abort on that destination conflict. $R8 selects the authoritative backup for this pass.
  ${if} $R0 != 0
    StrCpy $R8 $perUserDataBackup
    StrCpy $retryRegisteredBrandedBackup $perUserDataBackupBranded
    StrCpy $retryRegisteredSomaBackup $perUserDataBackupSoma
    ${if} $installMode == "all"
      StrCpy $R8 $perMachineDataBackup
      StrCpy $retryRegisteredBrandedBackup $perMachineDataBackupBranded
      StrCpy $retryRegisteredSomaBackup $perMachineDataBackupSoma
    ${endif}
    # SHELL_CONTEXT pass: the old installation sits at $INSTDIR (an update installs over it).
    !insertmacro uninstallFailureRecoveryAt $INSTDIR $R8 $retryRegisteredBrandedBackup $retryRegisteredSomaBackup
  ${endif}

  # A current-user install has no second pass, so restore every cached root. An all-users install
  # restores HKLM here and keeps HKCU protected for the following explicit pass.
  ${if} $installMode == "all"
    ${if} $perMachineInstallDirCache == $perUserInstallDirCache
      DetailPrint `Keeping the shared data folder protected for the matching per-user uninstall pass.`
    ${else}
      !insertmacro restoreNestedDataRoot $perMachineInstallDirCache $perMachineDataBackup
      !insertmacro quitIfDataRestoreFailed
    ${endif}
  ${else}
    !insertmacro restoreAllNestedDataRoots
    !insertmacro quitIfDataRestoreFailed
    Call ensureExistingUninstallerIsWritable
  ${endif}
!macroend

!macro customUnInstallCheckCurrentUser
  ${if} $R0 != 0
    # installMode==all pass: it removes a stray PER-USER install, which may live anywhere —
    # $INSTDIR/$appExe describe the new (machine-wide) target, not it. Use the location cached in
    # customInit: reading the registry HERE is useless for the spurious-failure case, because a
    # successful per-user uninstall deletes InstallLocation before returning its (untrustworthy)
    # exit code. Empty cache means no per-user install was registered at install start; keep
    # electron-builder's default fatal handling rather than retry against an unknown directory.
    ${if} $perUserInstallDirCache == ""
      ${ifNot} ${Silent}
        MessageBox MB_OK|MB_ICONEXCLAMATION "$(uninstallFailed): $R0" /SD IDOK
      ${endif}
      DetailPrint `Uninstall was not successful. Uninstaller error code: $R0.`
      !insertmacro restoreAllNestedDataRoots
      !insertmacro quitWithInstallFailure
    ${endif}
    !insertmacro uninstallFailureRecoveryAt $perUserInstallDirCache $perUserDataBackup $perUserDataBackupBranded $perUserDataBackupSoma
  ${endif}
  # The old uninstall may have removed its registry key, so restore using the path cached before
  # either pass rather than reading InstallLocation here. Recovery must finish first because the
  # still-preserved backup is what keeps a recreated data directory from short-circuiting retry.
  !insertmacro restoreNestedDataRoot $perUserInstallDirCache $perUserDataBackup
  !insertmacro quitIfDataRestoreFailed
  Call ensureExistingUninstallerIsWritable
!macroend

!endif
