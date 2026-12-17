@echo off
setlocal
cd /d "%~dp0" || exit /b 1
set "runtime=bun.exe"
where bun.exe >nul 2>nul && goto install
where omp.exe >nul 2>nul || (
    echo Install Bun from https://bun.sh/ and try again.
    goto failed
)
set "runtime=omp.exe"
set "BUN_BE_BUN=1"
:install
%runtime% install --frozen-lockfile || goto failed
%runtime% node_modules\vite\bin\vite.js build || goto failed
%runtime% node_modules\vite\bin\vite.js preview --open || goto failed
exit /b 0
:failed
pause
exit /b 1
