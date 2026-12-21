; BlueMolDraft installer hooks (Tauri NSIS). .bdraft documents open in BlueMolDraft; ChemDraw XML, molfiles, SD files,
; reaction files and SMILES get an "Open with" entry only, so they keep opening where they did. For this user only.

!macro NSIS_HOOK_POSTINSTALL
  WriteRegStr HKCU "Software\Classes\.bdraft" "" "BlueMolDraft.Document"
  WriteRegStr HKCU "Software\Classes\BlueMolDraft.Document" "" "BlueMolDraft document"
  WriteRegStr HKCU "Software\Classes\BlueMolDraft.Document\DefaultIcon" "" "$INSTDIR\${MAINBINARYNAME}.exe,0"
  WriteRegStr HKCU "Software\Classes\BlueMolDraft.Document\shell\open\command" "" '"$INSTDIR\${MAINBINARYNAME}.exe" "%1"'
  WriteRegStr HKCU "Software\Classes\BlueMolDraft.Structure" "" "Chemical structure for BlueMolDraft"
  WriteRegStr HKCU "Software\Classes\BlueMolDraft.Structure\DefaultIcon" "" "$INSTDIR\${MAINBINARYNAME}.exe,0"
  WriteRegStr HKCU "Software\Classes\BlueMolDraft.Structure\shell\open\command" "" '"$INSTDIR\${MAINBINARYNAME}.exe" "%1"'
  WriteRegStr HKCU "Software\Classes\Applications\${MAINBINARYNAME}.exe\shell\open\command" "" '"$INSTDIR\${MAINBINARYNAME}.exe" "%1"'
  WriteRegStr HKCU "Software\Classes\Applications\${MAINBINARYNAME}.exe" "FriendlyAppName" "BlueMolDraft"
  WriteRegStr HKCU "Software\Classes\.cdxml\OpenWithProgids" "BlueMolDraft.Structure" ""
  WriteRegStr HKCU "Software\Classes\.mol\OpenWithProgids" "BlueMolDraft.Structure" ""
  WriteRegStr HKCU "Software\Classes\.sdf\OpenWithProgids" "BlueMolDraft.Structure" ""
  WriteRegStr HKCU "Software\Classes\.sd\OpenWithProgids" "BlueMolDraft.Structure" ""
  WriteRegStr HKCU "Software\Classes\.rxn\OpenWithProgids" "BlueMolDraft.Structure" ""
  WriteRegStr HKCU "Software\Classes\.smi\OpenWithProgids" "BlueMolDraft.Structure" ""
  WriteRegStr HKCU "Software\Classes\.smiles\OpenWithProgids" "BlueMolDraft.Structure" ""
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, i 0, i 0)'
!macroend

!macro NSIS_HOOK_POSTUNINSTALL
  DeleteRegKey HKCU "Software\Classes\BlueMolDraft.Document"
  DeleteRegKey HKCU "Software\Classes\BlueMolDraft.Structure"
  DeleteRegValue HKCU "Software\Classes\.bdraft" ""
  DeleteRegKey HKCU "Software\Classes\Applications\${MAINBINARYNAME}.exe"
  DeleteRegValue HKCU "Software\Classes\.cdxml\OpenWithProgids" "BlueMolDraft.Structure"
  DeleteRegValue HKCU "Software\Classes\.mol\OpenWithProgids" "BlueMolDraft.Structure"
  DeleteRegValue HKCU "Software\Classes\.sdf\OpenWithProgids" "BlueMolDraft.Structure"
  DeleteRegValue HKCU "Software\Classes\.sd\OpenWithProgids" "BlueMolDraft.Structure"
  DeleteRegValue HKCU "Software\Classes\.rxn\OpenWithProgids" "BlueMolDraft.Structure"
  DeleteRegValue HKCU "Software\Classes\.smi\OpenWithProgids" "BlueMolDraft.Structure"
  DeleteRegValue HKCU "Software\Classes\.smiles\OpenWithProgids" "BlueMolDraft.Structure"
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, i 0, i 0)'
!macroend
