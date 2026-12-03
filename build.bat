@echo off
rem Build dist\JumpRope.exe with the csc.exe that ships with Windows, then copy game files.
setlocal
set "ROOT=%~dp0"
set "CSC=%WINDIR%\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
if not exist "%CSC%" set "CSC=%WINDIR%\Microsoft.NET\Framework\v4.0.30319\csc.exe"
if not exist "%CSC%" (echo csc.exe not found & exit /b 1)

if not exist "%ROOT%dist" mkdir "%ROOT%dist"
if exist "%ROOT%dist\game" rmdir /s /q "%ROOT%dist\game"

"%CSC%" /nologo /codepage:65001 /target:winexe /optimize+ /out:"%ROOT%dist\JumpRope.exe" /r:System.Windows.Forms.dll "%ROOT%launcher\JumpRope.cs"
if errorlevel 1 (echo BUILD FAILED & exit /b 1)

robocopy "%ROOT%game" "%ROOT%dist\game" /E /XF tests.html /XD tests /NFL /NDL /NJH /NJS /NP >nul
if %ERRORLEVEL% GEQ 8 (echo COPY FAILED & exit /b 1)

echo BUILD OK: %ROOT%dist\JumpRope.exe
exit /b 0
