!ifndef OPEN_SCIENCE_INSTALL_PROCESSES_NSH
!define OPEN_SCIENCE_INSTALL_PROCESSES_NSH
!include LogicLib.nsh

# Sizeof PROCESSENTRY32W: th32DefaultHeapID is pointer-sized.
!if ${NSIS_PTR_SIZE} > 4
  !define /ifndef OPEN_SCIENCE_PROCESS_ENTRY_SIZE 568
!else
  !define /ifndef OPEN_SCIENCE_PROCESS_ENTRY_SIZE 556
!endif

# A normal interactive Windows session contains protected services (Defender, WMI, audio,
# vendor daemons, and similar processes) whose limited-query handles are denied even to the
# logged-in user. Those unrelated processes must not make the install-directory inventory fail.
# If a process handle cannot be opened, we only fail closed when its image name can be one of the
# executables shipped inside this installation. Accessible processes still use their exact full
# image path, so another Soma installation with a readable path is never matched or terminated.
!macro openScienceInstallProcessNameMayBelongToInstall NAME RESULT
  StrCpy ${RESULT} 0
  ${If} "${NAME}" == "soma.exe"
  ${OrIf} "${NAME}" == "open-science.exe"
  ${OrIf} "${NAME}" == "micromamba.exe"
  ${OrIf} "${NAME}" == "micromamba-compat.exe"
  ${OrIf} "${NAME}" == "notebook-appcontainer-host.exe"
  ${OrIf} "${NAME}" == "open-science-update-progress.exe"
  ${OrIf} "${NAME}" == "credential_identity_probe.exe"
  ${OrIf} "${NAME}" == "credential_key_validator.exe"
  ${OrIf} "${NAME}" == "credential_secret.exe"
  ${OrIf} "${NAME}" == "elevate.exe"
  ${OrIf} "${NAME}" == "Uninstall soma.exe"
  ${OrIf} "${NAME}" == "Uninstall open-science.exe"
    StrCpy ${RESULT} 1
  ${EndIf}
!macroend

# Decide whether an OpenProcess or QueryFullProcessImageNameW failure leaves the path-scoped
# inventory unproven. Exited processes (6/87/1168), session 0 services, and access-denied
# processes whose image name cannot belong to the installation are harmless. A denied handle for
# a possible Soma/helper image still fails closed because it may be an elevated app from ROOT.
!macro openScienceInstallProcessFailureIsBlocker ERROR SESSION PROCESS_NAME RESULT
  StrCpy ${RESULT} 1
  ${If} ${SESSION} = 0
    StrCpy ${RESULT} 0
  ${Else}
    ${If} ${ERROR} = 6
    ${OrIf} ${ERROR} = 87
    ${OrIf} ${ERROR} = 1168
      StrCpy ${RESULT} 0
    ${ElseIf} ${ERROR} = 5
      !insertmacro openScienceInstallProcessNameMayBelongToInstall "${PROCESS_NAME}" ${RESULT}
    ${EndIf}
  ${EndIf}
!macroend

# Finds ("find") or terminates ("stop") every process whose full image path is inside ROOT, and
# leaves "0" (at least one match), "1" (none) or "error" (no process inventory) in RESULT.
# Enumerates in-process with Toolhelp instead of launching PowerShell/WMI. The trailing-backslash
# boundary keeps sibling directories from matching, and the current process is never a target.
# Uses only registers so callers parsed before Var declarations can use it.
!macro openScienceInstallProcesses ROOT ACTION RESULT
  !define _OSP_ID ${__LINE__}
  !if "${ACTION}" == "stop"
    # PROCESS_QUERY_LIMITED_INFORMATION | PROCESS_TERMINATE
    !define _OSP_ACCESS 0x1001
  !else
    !define _OSP_ACCESS 0x1000
  !endif
  Push $R1
  Push $R2
  Push $R3
  Push $R4
  Push $R5
  Push $R6
  Push $R7
  Push $R8
  Push $R9
  Push 0
  retry_inventory_${_OSP_ID}:
  StrCpy $R2 "${ROOT}"
  trim_${_OSP_ID}:
    StrCpy $R3 $R2 1 -1
    ${If} $R3 == "\"
      StrCpy $R2 $R2 -1
      Goto trim_${_OSP_ID}
    ${EndIf}
  StrCpy $R2 "$R2\"
  StrLen $R3 $R2
  StrCpy $R9 1
  System::Call 'kernel32::GetCurrentProcessId()i.R1'
  # System services and protected processes can reject a limited query. The blocker helper below
  # ignores unrelated image names and still fails closed for an inaccessible image that could
  # belong to this installation.
  StrCpy $R0 -1
  System::Call 'kernel32::ProcessIdToSessionId(i R1, *i .R0)i.R7'
  ${If} $R7 = 0
    StrCpy $R9 "error"
  ${EndIf}
  System::Call 'kernel32::CreateToolhelp32Snapshot(i 2, i 0)p.R4'
  ${If} $R4 = -1
  ${OrIf} $R4 = 0
    StrCpy $R9 "error"
  ${Else}
    System::Alloc ${OPEN_SCIENCE_PROCESS_ENTRY_SIZE}
    Pop $R5
    System::Call '*$R5(i ${OPEN_SCIENCE_PROCESS_ENTRY_SIZE})'
    System::Call 'kernel32::Process32FirstW(pR4, pR5)i.R6 ?e'
    loop_${_OSP_ID}:
      Pop $R7
      ${If} $R6 = 0
        # ERROR_NO_MORE_FILES ends a complete walk; anything else leaves the inventory unproven.
        ${If} $R7 <> 18
          StrCpy $R9 "error"
        ${EndIf}
        Goto done_${_OSP_ID}
      ${EndIf}
      System::Call '*$R5(i, i, i .R7)'
      ${If} $R7 <> $R1
      ${AndIf} $R7 <> 0
        StrCpy $R6 -1
        System::Call 'kernel32::ProcessIdToSessionId(i R7, *i .R6)i.R8'
        Push $R6
        System::Call 'kernel32::OpenProcess(i ${_OSP_ACCESS}, i 0, i R7)p.R8 ?e'
        ${If} $R8 <> 0
          Pop $R7
          Pop $R6
          Push $R6
          System::Call 'kernel32::QueryFullProcessImageNameW(pR8, i 0, w .R6, *i ${NSIS_MAX_STRLEN})i.R7 ?e'
          ${If} $R7 <> 0
            StrCpy $R6 $R6 $R3
            # LogicLib == is case-insensitive, like the previous CIM prefix match.
            ${If} $R6 == $R2
              StrCpy $R9 0
              !if "${ACTION}" == "stop"
                System::Call 'kernel32::TerminateProcess(pR8, i 1)'
              !endif
            ${EndIf}
          ${EndIf}
          System::Call 'kernel32::CloseHandle(pR8)'
          Pop $R8
          Pop $R6
          ${If} $R7 = 0
            System::Call '*$R5(i, i, i, p, i, i, i, i, i, &w260 .R0)'
            !insertmacro openScienceInstallProcessFailureIsBlocker $R8 $R6 "$R0" $R7
            ${If} $R7 = 1
              !if "${ACTION}" == "stop"
                ${If} $R9 <> 0
                  StrCpy $R9 "error"
                ${EndIf}
              !else
                StrCpy $R9 "error"
              !endif
            ${EndIf}
          ${EndIf}
          !if "${ACTION}" != "stop"
            ${If} $R9 == 0
              Goto done_${_OSP_ID}
            ${EndIf}
          !endif
        ${Else}
          Pop $R7
          Pop $R6
          System::Call '*$R5(i, i, i, p, i, i, i, i, i, &w260 .R0)'
          !insertmacro openScienceInstallProcessFailureIsBlocker $R7 $R6 "$R0" $R8
          ${If} $R8 = 1
            !if "${ACTION}" == "stop"
              ${If} $R9 <> 0
                StrCpy $R9 "error"
              ${EndIf}
            !else
              StrCpy $R9 "error"
            !endif
          ${EndIf}
        ${EndIf}
      ${EndIf}
      System::Call 'kernel32::Process32NextW(pR4, pR5)i.R6 ?e'
      Goto loop_${_OSP_ID}
    done_${_OSP_ID}:
    System::Free $R5
    System::Call 'kernel32::CloseHandle(pR4)'
  ${EndIf}
  Pop $R4
  ${If} $R9 == "error"
    ${If} $R4 == 0
      Push 1
      Sleep 50
      Goto retry_inventory_${_OSP_ID}
    ${EndIf}
  ${EndIf}
  StrCpy $R0 $R9
  Pop $R9
  Pop $R8
  Pop $R7
  Pop $R6
  Pop $R5
  Pop $R4
  Pop $R3
  Pop $R2
  Pop $R1
  StrCpy ${RESULT} $R0
  !undef _OSP_ACCESS
  !undef _OSP_ID
!macroend

!endif
