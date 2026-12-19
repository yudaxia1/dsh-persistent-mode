@echo off
setlocal
set "RUNTIME=%~dp0.verification\rc4\node_modules\node-win-x64\bin\node.exe"
if not exist "%RUNTIME%" (
  echo Local Node 24 runtime missing. See TRIAL.md.
  pause
  exit /b 1
)
if /I "%~1"=="--check" (
  "%RUNTIME%" "%~dp0scripts\start-web.mjs" --check
  exit /b
)
"%RUNTIME%" "%~dp0scripts\start-web.mjs"
if errorlevel 1 pause
