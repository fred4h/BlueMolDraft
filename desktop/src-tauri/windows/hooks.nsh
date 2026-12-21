; BlueDraft installer hooks (Tauri NSIS). .bdraft documents open in BlueDraft; ChemDraw XML, molfiles, SD files,
; reaction files and SMILES get an "Open with" entry only, so they keep opening where they did. For this user only.

!macro NSIS_HOOK_POSTINSTALL
  WriteRegStr HKCU "Software\Classes\.bdraft" "" "BlueDraft.Document"
  WriteRegStr HKCU "Software\Classes\BlueDraft.Document" "" "BlueDraft document"
  WriteRegStr HKCU "Software\Classes\BlueDraft.Document\DefaultIcon" "" "$INSTDIR\${MAINBINARYNAME}.exe,0"
  WriteRegStr HKCU "Software\Classes\BlueDraft.Document\shell\open\command" "" '"$INSTDIR\${MAINBINARYNAME}.exe" "%1"'
  WriteRegStr HKCU "Software\Classes\BlueDraft.Structure" "" "Chemical structure for BlueDraft"
  WriteRegStr HKCU "Software\Classes\BlueDraft.Structure\DefaultIcon" "" "$INSTDIR\${MAINBINARYNAME}.exe,0"
  WriteRegStr HKCU "Software\Classes\BlueDraft.Structure\shell\open\command" "" '"$INSTDIR\${MAINBINARYNAME}.exe" "%1"'
  WriteRegStr HKCU "Software\Classes\Applications\${MAINBINARYNAME}.exe\shell\open\command" "" '"$INSTDIR\${MAINBINARYNAME}.exe" "%1"'
  WriteRegStr HKCU "Software\Classes\Applications\${MAINBINARYNAME}.exe" "FriendlyAppName" "BlueDraft"
  WriteRegStr HKCU "Software\Classes\.cdxml\OpenWithProgids" "BlueDraft.Structure" ""
  WriteRegStr HKCU "Software\Classes\.mol\OpenWithProgids" "BlueDraft.Structure" ""
  WriteRegStr HKCU "Software\Classes\.sdf\OpenWithProgids" "BlueDraft.Structure" ""
  WriteRegStr HKCU "Software\Classes\.sd\OpenWithProgids" "BlueDraft.Structure" ""
  WriteRegStr HKCU "Software\Classes\.rxn\OpenWithProgids" "BlueDraft.Structure" ""
  WriteRegStr HKCU "Software\Classes\.smi\OpenWithProgids" "BlueDraft.Structure" ""
  WriteRegStr HKCU "Software\Classes\.smiles\OpenWithProgids" "BlueDraft.Structure" ""
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, i 0, i 0)'
!macroend

!macro NSIS_HOOK_POSTUNINSTALL
  DeleteRegKey HKCU "Software\Classes\BlueDraft.Document"
  DeleteRegKey HKCU "Software\Classes\BlueDraft.Structure"
  DeleteRegValue HKCU "Software\Classes\.bdraft" ""
  DeleteRegKey HKCU "Software\Classes\Applications\${MAINBINARYNAME}.exe"
  DeleteRegValue HKCU "Software\Classes\.cdxml\OpenWithProgids" "BlueDraft.Structure"
  DeleteRegValue HKCU "Software\Classes\.mol\OpenWithProgids" "BlueDraft.Structure"
  DeleteRegValue HKCU "Software\Classes\.sdf\OpenWithProgids" "BlueDraft.Structure"
  DeleteRegValue HKCU "Software\Classes\.sd\OpenWithProgids" "BlueDraft.Structure"
  DeleteRegValue HKCU "Software\Classes\.rxn\OpenWithProgids" "BlueDraft.Structure"
  DeleteRegValue HKCU "Software\Classes\.smi\OpenWithProgids" "BlueDraft.Structure"
  DeleteRegValue HKCU "Software\Classes\.smiles\OpenWithProgids" "BlueDraft.Structure"
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, i 0, i 0)'
!macroend
