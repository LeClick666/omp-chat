@echo off
setlocal DisableDelayedExpansion
title OMP Chat - Live Development
cd /d "%~dp0" || goto failed
set "OMP_UI_INSTALL_DIR="
if not defined OMP_UI_HOME set "OMP_UI_HOME=%LOCALAPPDATA%\OMP Chat"
set "runtime=bun.exe"
where /q bun.exe && goto launch
set "BUN_BE_BUN=1"
set "runtime=omp.exe"
where /q omp.exe && goto launch
set "runtime=%LOCALAPPDATA%\omp\omp.exe"
if exist "%runtime%" goto launch
echo Install Bun from https://bun.sh/ or install OMP, then try again.
goto failed

:launch
"%runtime%" scripts\launch.mjs --dev || goto failed
exit /b 0
:failed
pause
exit /b 1
