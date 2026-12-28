@echo off
chcp 65001 > nul
echo ============================================
echo  LearnOps AI - HRD Operations Studio (Demo)
echo ============================================
echo.
if not exist node_modules (
  echo [1/2] Installing dependencies...
  call npm install
)
echo [2/2] Starting local dev server on http://localhost:3300 ...
echo       Press Ctrl+C to stop.
echo.
call npm run dev
pause
