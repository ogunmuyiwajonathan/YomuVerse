; YomuVerse installer customisation for electron-builder (assisted NSIS).
;
; Screen flow, exactly four pages:
;   1. Welcome            full-window MUI welcome page (branded sidebar)
;   2. Install location   native directory page with required/available space
;   3. Installing         infiles page: smooth bar + live status text
;   4. Finish             branded page with Launch + Desktop shortcut boxes
;
; Installs are per-user only (%LOCALAPPDATA%\Programs\YomuVerse): no admin
; prompt, and the template's "install for all users / only me" page is
; skipped through customInstallMode. An in-place upgrade closes a running
; YomuVerse cleanly first (customCheckAppRunning) and never touches the
; user's library folder.
;
; electron-builder includes this file before its NSIS templates, so the
; macros below are the hooks its templates insert. Artwork comes from
; scripts/make-installer-assets.py.

!include "NsDialogs.nsh"
!include "LogicLib.nsh"

!ifndef BUILD_UNINSTALLER
  Var launchCheckBox
  Var desktopCheckBox
  Var YVDesktopLink
  Var YVLaunchLink
!endif

; --- Helpers (installer and uninstaller) -----------------------------------

; Close a running YomuVerse before files are replaced or removed. The default
; template check spawns PowerShell/tasklist, which stalled installs for tens
; of seconds; nsProcess asks the process table directly. A running app is
; asked to quit through --quit-for-update so it stops its engine and closes
; its database. Force-kill is only the last resort after ~12 s.
!macro yvCloseRunningApp
  ${nsProcess::FindProcess} "${APP_EXECUTABLE_FILENAME}" $0
  ${If} $0 == 0
    ${IfNot} ${Silent}
      DetailPrint "Closing the running YomuVerse..."
    ${EndIf}
    ${If} ${FileExists} "$INSTDIR\${APP_EXECUTABLE_FILENAME}"
      Exec '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" --quit-for-update'
    ${EndIf}
    StrCpy $1 0
    ${DoWhile} $1 < 48
      Sleep 250
      ${nsProcess::FindProcess} "${APP_EXECUTABLE_FILENAME}" $0
      ${If} $0 != 0
        ${ExitDo}
      ${EndIf}
      IntOp $1 $1 + 1
    ${Loop}
    ${nsProcess::FindProcess} "${APP_EXECUTABLE_FILENAME}" $0
    ${If} $0 == 0
      ${IfNot} ${Silent}
        DetailPrint "YomuVerse did not exit in time; closing it now..."
      ${EndIf}
      ${nsProcess::KillProcess} "${APP_EXECUTABLE_FILENAME}" $0
      Sleep 500
    ${EndIf}
  ${EndIf}
!macroend

!macro customCheckAppRunning
  !ifdef BUILD_UNINSTALLER
    !insertmacro yvCloseRunningApp
  !else
    ; Show DetailPrint lines on the Installing page as live status text.
    SetDetailsPrint both
    DetailPrint "Preparing to install YomuVerse..."
    !insertmacro yvCloseRunningApp
    ; Lets installer-overrides.nsh replace the template's two-pass
    ; unpack-then-copy with a single direct extraction (see that file).
    ; PROJECT_DIR is defined by electron-builder (never hard-code paths).
    !include "${PROJECT_DIR}\build\installer-overrides.nsh"
  !endif
!macroend

; --- Per-user only: skip the template's install-mode page -------------------
; multiUserUi.nsh inserts customInstallMode before showing its page; forcing
; the current-user mode picks %LOCALAPPDATA%\Programs\YomuVerse and skips the
; page on both the installer and the uninstaller.
!macro customInstallMode
  StrCpy $isForceCurrentInstall "1"
!macroend

!ifndef BUILD_UNINSTALLER

; --- Screen 1 + 2: Welcome, then Install location ---------------------------
; The Welcome page is a full-window page; the directory page (and Installing)
; use the compact header bitmap. MUI consumes the page defines once, so the
; header texts are defined here for the directory page declared next.
!macro customWelcomePage
  !define MUI_WELCOMEPAGE_TITLE "Welcome to YomuVerse"
  !define MUI_WELCOMEPAGE_TEXT "YomuVerse is a desktop manga reader for Windows.$\r$\n$\r$\nSetup installs it for your Windows account only, so it does not ask for administrator rights.$\r$\n$\r$\nClick Next to choose where YomuVerse goes."
  !insertmacro MUI_PAGE_WELCOME

  !define MUI_PAGE_HEADER_TEXT "Choose where to install YomuVerse"
  !define MUI_PAGE_HEADER_SUBTEXT "Setup will install YomuVerse in the folder below. Click Browse to pick another folder."
  !define MUI_DIRECTORYPAGE_TEXT_TOP "YomuVerse installs for your Windows account only, so no administrator rights are needed. The required and available space on this drive are shown below."
  !define MUI_DIRECTORYPAGE_TEXT_DESTINATION "Destination folder"
!macroend

; --- Screen 3: Installing ----------------------------------------------------
; Inserted right before MUI_PAGE_INSTFILES, so these defines apply to it.
!macro customPageAfterChangeDir
  !define MUI_PAGE_HEADER_TEXT "Installing YomuVerse"
  !define MUI_PAGE_HEADER_SUBTEXT "Setup is copying YomuVerse to your computer."
  !define MUI_INSTFILESPAGE_PROGRESSBAR "smooth"
!macroend

; --- Screen 4: Finish --------------------------------------------------------
!macro customFinishPage
  Page custom YVFinishCreate YVFinishLeave

  Function YVFinishCreate
    nsDialogs::Create 1044
    Pop $0
    ${If} $0 == error
      Abort
    ${EndIf}

    File "/oname=$PLUGINSDIR\modern-wizard.bmp" "${MUI_WELCOMEFINISHPAGE_BITMAP}"
    ${NSD_CreateBitmap} 0u 0u 109u 193u ""
    Pop $1
    !insertmacro MUI_INTERNAL_FULLWINDOW_LOADWIZARDIMAGE "" $1 "$PLUGINSDIR\modern-wizard.bmp" $2

    ${NSD_CreateLabel} 120u 10u 195u 28u "YomuVerse is ready"
    Pop $0
    CreateFont $1 "$(^Font)" "12" "600"
    SendMessage $0 ${WM_SETFONT} $1 1

    ${NSD_CreateLabel} 120u 38u 195u 46u "YomuVerse ${VERSION} is installed.$\r$\n$\r$\nYour library stays in your own folder."
    Pop $0

    ${NSD_CreateCheckbox} 120u 94u 195u 12u "Launch YomuVerse"
    Pop $launchCheckBox
    ${NSD_Check} $launchCheckBox

    ${NSD_CreateCheckbox} 120u 112u 195u 12u "Create a desktop shortcut"
    Pop $desktopCheckBox
    ${NSD_Check} $desktopCheckBox

    ; Finish page: Next relabelled Finish; Back and Cancel are not offered.
    GetDlgItem $0 $HWNDPARENT 1
    SendMessage $0 ${WM_SETTEXT} 0 "STR:Finish"
    GetDlgItem $0 $HWNDPARENT 3
    ShowWindow $0 ${SW_HIDE}
    GetDlgItem $0 $HWNDPARENT 2
    ShowWindow $0 ${SW_HIDE}

    nsDialogs::Show
  FunctionEnd

  Function YVFinishLeave
    ; Desktop shortcut: installed during setup; removed only if unchecked.
    ${NSD_GetState} $desktopCheckBox $0
    ${If} $0 == ${BST_UNCHECKED}
      ${If} $YVDesktopLink != ""
        Delete "$YVDesktopLink"
      ${EndIf}
    ${EndIf}

    ${NSD_GetState} $launchCheckBox $0
    ${If} $0 == ${BST_CHECKED}
      ${If} $YVLaunchLink != ""
        HideWindow
        ExecShell "open" "$YVLaunchLink"
      ${EndIf}
    ${EndIf}
  FunctionEnd
!macroend

; Captured right before the finish page so its checkboxes act on what setup
; actually created.
!macro customInstall
  StrCpy $YVDesktopLink "$newDesktopLink"
  StrCpy $YVLaunchLink "$launchLink"
  DetailPrint "YomuVerse is ready."
!macroend

!else

; --- Uninstaller -------------------------------------------------------------
; Branded welcome page; the sidebar artwork comes from the installerSidebar
; bitmap the builder already points MUI_UNWELCOMEFINISHPAGE_BITMAP at.
!macro customUnWelcomePage
  !define MUI_UNWELCOMEPAGE_TITLE "Uninstall YomuVerse"
  !define MUI_UNWELCOMEPAGE_TEXT "Setup will remove YomuVerse ${VERSION} from your computer.$\r$\n$\r$\nYour manga library, downloads and reading data stay in your own folder and are never deleted. You can keep or delete YomuVerse's settings when asked.$\r$\n$\r$\nClick Next to continue."
  !insertmacro MUI_UNPAGE_WELCOME
!macroend

; Asked during a normal uninstall. Silent uninstalls (including the step an
; in-place upgrade runs first) skip the prompt and keep everything.
; The manga library folder is never touched here — only the app's own
; settings folders when the user explicitly chooses to delete data.
!macro unregisterFileAssociations
  ${IfNot} ${Silent}
    MessageBox MB_YESNO|MB_ICONQUESTION|MB_DEFBUTTON1 "Keep your YomuVerse settings and app data?$\r$\n$\r$\nYes (recommended): keep your settings and reading history so a reinstall picks up where you left off.$\r$\nNo: also delete YomuVerse's settings and app data from this PC. Your manga library folder is never deleted." IDYES YVKeepData
    RMDir /r "$APPDATA\YomuVerse"
    RMDir /r "$APPDATA\yomuverse"
    YVKeepData:
  ${EndIf}
!macroend

!endif
