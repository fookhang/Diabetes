@echo off
setlocal EnableExtensions DisableDelayedExpansion
cd /d "%~dp0.." || exit /b 1
set "PY=python"
if exist "backend\.venv\Scripts\python.exe" set "PY=backend\.venv\Scripts\python.exe"
"%PY%" -X utf8 -B "android\connect_usb.py" --update
set "RESULT=%ERRORLEVEL%"
pause
exit /b %RESULT%
