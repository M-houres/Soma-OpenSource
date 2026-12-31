@echo off
setlocal
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy Bypass -File "%~dp0backup-and-reset-soma-database.ps1" %*
set "somaExit=%ERRORLEVEL%"
echo.
pause
exit /b %somaExit%
