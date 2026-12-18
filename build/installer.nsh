; YomuVerse NSIS customisation for electron-builder (assisted installer).
; Included via build.nsis.include. Macros used here must be defined before the
; template includes them — this file is included first by electron-builder.

!include "NsDialogs.nsh"
!include "LogicLib.nsh"

!ifndef BUILD_UNINSTALLER
Var launchCheckBox
Var desktopCheckBox
Var YVInstallMode
Var YVDesktopLink
Var YVLaunchLink
!endif

!macro customHeader
  ; Colours stay at builder defaults (MUI_BGCOLOR is already defined by the
  ; generated preamble); branding comes from the header/sidebar BMPs.
!macroend

!macro customInit
  ; Capture template state into our own vars (template Vars are declared
  ; after this file is included, so our functions cannot reference them).
  StrCpy $YVInstallMode $installMode
  ; Friendly status text is set in customInstall (DetailPrint); SectionSetText
  ; here referenced ${INSTALL_SECTION_ID}, which is undefined at this include
  ; point and fails the NSIS compile (warning treated as error).
!macroend

!macro customInstall
  ; Runs after files and shortcuts are in place (details view only).
  DetailPrint "YomuVerse: creating shortcuts..."
  StrCpy $YVDesktopLink "$newDesktopLink"
  StrCpy $YVLaunchLink "$launchLink"
  DetailPrint "YomuVerse: almost done..."
!macroend

; ---------------------------------------------------------------------------
; Finish page: YomuVerse is ready + Launch (default on) + Desktop shortcut
; (default on). Replaces the template finish page (customFinishPage hook).
; ---------------------------------------------------------------------------
!macro customFinishPage
  Page custom customFinishPageCreate customFinishPageLeave
!macroend

!ifndef BUILD_UNINSTALLER
Function customFinishPageCreate
  nsDialogs::Create 1018
  Pop $0

  ${NSD_CreateLabel} 0 0 100% 30u "YomuVerse is ready.$\r$\n$\r$\nThank you for installing YomuVerse. Your library and settings are always kept safe during updates and reinstalls."
  ${NSD_CreateCheckbox} 0 46u 100% 10u "Launch YomuVerse"
  Pop $launchCheckBox
  ${NSD_SetState} $launchCheckBox 1

  ${NSD_CreateCheckbox} 0 62u 100% 10u "Create desktop shortcut"
  Pop $desktopCheckBox
  ${NSD_SetState} $desktopCheckBox 1

  nsDialogs::Show

  ; Wizard buttons: relabel Next -> Finish, hide Back.
  GetDlgItem $0 $HWNDPARENT 1
  SendMessage $0 ${WM_SETTEXT} 0 "STR:Finish"
  GetDlgItem $0 $HWNDPARENT 3
  ShowWindow $0 ${SW_HIDE}
FunctionEnd

Function customFinishPageLeave
  ${NSD_GetState} $desktopCheckBox $0
  ${If} $0 != 1
    ${If} $YVDesktopLink != ""
      Delete "$YVDesktopLink"
    ${EndIf}
  ${EndIf}

  ${NSD_GetState} $launchCheckBox $0
  ${If} $0 == 1
    ; Per-user installs (the default) launch directly. For an all-users
    ; (elevated) install, skip auto-launch so the app never starts as admin;
    ; the user can open it from the Start menu unelevated.
    ${If} $YVInstallMode != "all"
      HideWindow
      ExecShell "open" "$YVLaunchLink" ""
    ${EndIf}
  ${EndIf}
FunctionEnd
!endif

; ---------------------------------------------------------------------------
; Uninstall: ask about user data, default KEEP.
; Hooked via unregisterFileAssociations, which the template expands inside
; the uninstall section (after file removal, before its optional app-data
; deletion block — ours stays disabled via deleteAppDataOnUninstall: false).
; Silent uninstalls skip the prompt and always keep data.
; ---------------------------------------------------------------------------
!macro unregisterFileAssociations
  ${IfNot} ${Silent}
    MessageBox MB_YESNO|MB_ICONQUESTION|MB_TOPMOST "Keep your YomuVerse library and settings?$\r$\n$\r$\nChoose Yes to keep everything (recommended).$\r$\nChoose No to permanently delete your library, settings and reading history." IDYES YVKeepUserData
    RMDir /r "$APPDATA\YomuVerse"
    RMDir /r "$APPDATA\yomuverse"
    RMDir /r "$DOCUMENTS\yomuverse"
    YVKeepUserData:
  ${EndIf}
!macroend
