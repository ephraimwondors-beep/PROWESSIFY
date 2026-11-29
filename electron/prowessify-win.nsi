Unicode true
Name "Prowessify"
Caption "Prowessify Desktop"
OutFile "../server/packages/Prowessify-Windows.exe"
Icon "prowessify.ico"
RequestExecutionLevel user
SilentInstall silent
AutoCloseWindow true
ShowInstDetails nevershow

VIProductVersion "1.2.0.0"
VIAddVersionKey "ProductName" "Prowessify Desktop"
VIAddVersionKey "FileDescription" "Prowessify Holistic Educational Ecosystem Launcher"
VIAddVersionKey "CompanyName" "Prowessify"
VIAddVersionKey "FileVersion" "1.2.0.0"
VIAddVersionKey "ProductVersion" "1.2.0.0"
VIAddVersionKey "LegalCopyright" "Copyright (c) 2026 Prowessify"

!define APP_URL "https://ais-pre-bzvugtfypn7pwjduxaozas-198353619895.europe-west2.run.app"

Function LaunchWebApp
  SetRegView 64
  CreateDirectory "$LOCALAPPDATA\Prowessify"
  IfFileExists "$LOCALAPPDATA\Prowessify\Prowessify.exe" +2 0
    CopyFiles /SILENT "$EXEPATH" "$LOCALAPPDATA\Prowessify\Prowessify.exe"

  CreateDirectory "$SMPROGRAMS\Prowessify"
  CreateShortcut "$SMPROGRAMS\Prowessify\Prowessify.lnk" "$LOCALAPPDATA\Prowessify\Prowessify.exe" "" "$LOCALAPPDATA\Prowessify\Prowessify.exe" 0
  IfFileExists "$DESKTOP\Prowessify.lnk" +2 0
    CreateShortcut "$DESKTOP\Prowessify.lnk" "$LOCALAPPDATA\Prowessify\Prowessify.exe" "" "$LOCALAPPDATA\Prowessify\Prowessify.exe" 0

  ; 1. Check 64-bit & 32-bit Registry App Paths for Microsoft Edge
  ReadRegStr $0 HKLM "SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\msedge.exe" ""
  StrCmp $0 "" +4 0
  IfFileExists "$0" 0 +3
    Exec '"$0" --app=${APP_URL} --user-data-dir="$LOCALAPPDATA\Prowessify\EdgeProfile" --class=Prowessify'
    Return

  SetRegView 32
  ReadRegStr $0 HKLM "SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\msedge.exe" ""
  SetRegView 64
  StrCmp $0 "" +4 0
  IfFileExists "$0" 0 +3
    Exec '"$0" --app=${APP_URL} --user-data-dir="$LOCALAPPDATA\Prowessify\EdgeProfile" --class=Prowessify'
    Return

  ; 2. Check standard Microsoft Edge install paths
  IfFileExists "$PROGRAMFILES\Microsoft\Edge\Application\msedge.exe" 0 +3
    Exec '"$PROGRAMFILES\Microsoft\Edge\Application\msedge.exe" --app=${APP_URL} --user-data-dir="$LOCALAPPDATA\Prowessify\EdgeProfile" --class=Prowessify'
    Return
  IfFileExists "$PROGRAMFILES64\Microsoft\Edge\Application\msedge.exe" 0 +3
    Exec '"$PROGRAMFILES64\Microsoft\Edge\Application\msedge.exe" --app=${APP_URL} --user-data-dir="$LOCALAPPDATA\Prowessify\EdgeProfile" --class=Prowessify'
    Return
  IfFileExists "$PROGRAMFILES32\Microsoft\Edge\Application\msedge.exe" 0 +3
    Exec '"$PROGRAMFILES32\Microsoft\Edge\Application\msedge.exe" --app=${APP_URL} --user-data-dir="$LOCALAPPDATA\Prowessify\EdgeProfile" --class=Prowessify'
    Return

  ; 3. Check Registry App Paths and user installs for Google Chrome
  ReadRegStr $0 HKLM "SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\chrome.exe" ""
  StrCmp $0 "" +4 0
  IfFileExists "$0" 0 +3
    Exec '"$0" --app=${APP_URL} --user-data-dir="$LOCALAPPDATA\Prowessify\ChromeProfile" --class=Prowessify'
    Return

  ReadRegStr $0 HKCU "SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\chrome.exe" ""
  StrCmp $0 "" +4 0
  IfFileExists "$0" 0 +3
    Exec '"$0" --app=${APP_URL} --user-data-dir="$LOCALAPPDATA\Prowessify\ChromeProfile" --class=Prowessify'
    Return

  IfFileExists "$LOCALAPPDATA\Google\Chrome\Application\chrome.exe" 0 +3
    Exec '"$LOCALAPPDATA\Google\Chrome\Application\chrome.exe" --app=${APP_URL} --user-data-dir="$LOCALAPPDATA\Prowessify\ChromeProfile" --class=Prowessify'
    Return

  ; 4. Default browser fallback
  ExecShell "open" "${APP_URL}"
FunctionEnd

Section "Launch"
  Call LaunchWebApp
SectionEnd
