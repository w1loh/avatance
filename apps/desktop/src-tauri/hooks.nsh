!macro NSIS_HOOK_PREINSTALL
  Delete "$INSTDIR\node.exe"
  Delete "$INSTDIR\node-LICENSE.txt"
  RMDir /r "$INSTDIR\app"
!macroend

!macro NSIS_HOOK_POSTINSTALL
  WriteRegStr SHCTX "Software\Classes\Avatance.Index\DefaultIcon" "" "$\"$INSTDIR\file.ico$\",0"
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
!macroend
