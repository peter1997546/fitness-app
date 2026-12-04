@echo off
setlocal EnableExtensions
cd /d "%~dp0"
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\apk\run-with-node.ps1" "%~dp0scripts\apk\update-repo.mjs" %*
exit /b %ERRORLEVEL%
