@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 goto python
node tools\serve.mjs --open
if errorlevel 1 pause
exit /b
:python
where python >nul 2>nul
if errorlevel 1 goto py
python tools\serve.py
if errorlevel 1 pause
exit /b
:py
py -3 tools\serve.py
if errorlevel 1 pause
