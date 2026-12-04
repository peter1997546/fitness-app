@echo off
setlocal EnableExtensions
cd /d "%~dp0"
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\apk\run-with-node.ps1" "%~dp0scripts\apk\update-repo.mjs" %*
set EXITCODE=%ERRORLEVEL%
echo %CMDCMDLINE% | findstr /I /C:"%~nx0" >nul
if not errorlevel 1 pause
exit /b %EXITCODE%
