@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 goto python
node tools\serve.mjs --open
if not errorlevel 1 exit /b 0
:python
where py >nul 2>nul
if errorlevel 1 goto pythonexe
py -3 tools\serve.py
if not errorlevel 1 exit /b 0
:pythonexe
where python >nul 2>nul
if errorlevel 1 goto powershell
python tools\serve.py
if not errorlevel 1 exit /b 0
:powershell
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy Bypass -File "%~dp0tools\serve.ps1"
if errorlevel 1 pause
