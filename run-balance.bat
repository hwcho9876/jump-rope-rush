@echo off
rem Run balance simulator (game\tests\balance.html) in headless Edge and print the report.
rem Optional args: visitors per profile (default 40), profiles (default novice,average,expert)
setlocal
set "EDGE=%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe"
if not exist "%EDGE%" set "EDGE=%ProgramFiles%\Microsoft\Edge\Application\msedge.exe"
set "V=%~1"
if "%V%"=="" set "V=40"
set "P=%~2"
if "%P%"=="" set "P=novice,average,expert"
set "TMPPROF=%TEMP%\jumprope-balance-profile"
"%EDGE%" --headless=new --disable-gpu --no-first-run --user-data-dir="%TMPPROF%" --virtual-time-budget=900000 --dump-dom "file:///%~dp0game/tests/balance.html?v=%V%&prof=%P%" > "%TEMP%\jumprope-balance.html" 2>nul
powershell -NoProfile -Command "$h = Get-Content -Raw -Encoding UTF8 $env:TEMP'\jumprope-balance.html'; if ($h -match '(?s)<pre id=\"out\"[^>]*>(.*?)</pre>') { [System.Net.WebUtility]::HtmlDecode($matches[1]) } else { 'NO OUTPUT' }"
