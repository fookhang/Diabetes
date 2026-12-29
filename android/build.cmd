@echo off
setlocal
cd /d "%~dp0"
python -X utf8 build_sdk.py
if errorlevel 1 (echo Build failed. See the first error above.) else (echo Build verified. Check the output folder.)
pause
