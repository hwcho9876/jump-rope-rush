@echo off
rem Run game\tests.html in headless Edge and print results
setlocal
set "EDGE=%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe"
if not exist "%EDGE%" set "EDGE=%ProgramFiles%\Microsoft\Edge\Application\msedge.exe"
set "TMPPROF=%TEMP%\jumprope-test-profile"
"%EDGE%" --headless=new --disable-gpu --no-first-run --user-data-dir="%TMPPROF%" --virtual-time-budget=10000 --dump-dom "file:///%~dp0game/tests.html" > "%TEMP%\jumprope-tests.html" 2>nul
powershell -NoProfile -Command "$h = Get-Content -Raw -Encoding UTF8 $env:TEMP'\jumprope-tests.html'; if ($h -match '(?s)<pre id=\"out\"[^>]*>(.*?)</pre>') { [System.Net.WebUtility]::HtmlDecode($matches[1]) } else { 'NO OUTPUT' }"
