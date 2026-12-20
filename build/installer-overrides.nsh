; Single-pass file installation for the YomuVerse NSIS installer.
;
; electron-builder's stock installApplicationFiles writes app-64.7z into the
; plugins temp folder, extracts it into ANOTHER temp folder, then copies the
; whole tree into $INSTDIR - three writes and two reads of ~590 MB. This
; override extracts the archive straight into $INSTDIR: one read, one write.
;
; NSIS cannot define a macro inside another macro, so build/installer.nsh
; includes this file from inside its customCheckAppRunning macro expansion,
; which runs after the template defined installApplicationFiles (in
; include/installer.nsh) and before the install section uses it. Only the
; installer build has that macro; the uninstaller build skips this file.

!ifndef BUILD_UNINSTALLER

!macroundef installApplicationFiles

!macro installApplicationFiles
  ${IfNot} ${Silent}
    DetailPrint "Extracting YomuVerse ${VERSION}..."
  ${EndIf}

  Push $OUTDIR
  SetOutPath $PLUGINSDIR
  File "/oname=$PLUGINSDIR\app-64.${COMPRESSION_METHOD}" "${APP_64}"

  SetOutPath $INSTDIR
  Nsis7z::Extract "$PLUGINSDIR\app-64.${COMPRESSION_METHOD}"
  Pop $R0
  SetOutPath $R0
  Delete "$PLUGINSDIR\app-64.${COMPRESSION_METHOD}"

  ; Nsis7z::Extract drives the progress bar to 100%, then NSIS drops it back
  ; to a low instruction-based position once the call returns (electron-builder
  ; issue #10469). The slow work is done, so hide the bar instead of showing
  ; it jump backwards while the remaining files are written.
  ${IfNot} ${Silent}
    FindWindow $R1 "#32770" "" $HWNDPARENT
    ${If} $R1 != 0
      GetDlgItem $R1 $R1 1004
      ${If} $R1 != 0
        ShowWindow $R1 ${SW_HIDE}
      ${EndIf}
    ${EndIf}
  ${EndIf}

  DetailPrint "Finishing up..."

  ; Same remaining steps as the template: keep a copy of setup for the updater
  ; cache and drop the uninstaller into the install folder.
  !insertmacro copyFile "$EXEPATH" "$LOCALAPPDATA\${APP_INSTALLER_STORE_FILE}"
  File "/oname=${UNINSTALL_FILENAME}" "${UNINSTALLER_OUT_FILE}"
!macroend

!endif
