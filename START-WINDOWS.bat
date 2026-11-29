@echo off
chcp 65001 >nul
title BuildStock
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo  Node.js install nahi hai.
  echo  https://nodejs.org se "LTS" version download karke install karein,
  echo  phir is file par dobara double-click karein.
  echo.
  start https://nodejs.org
  pause
  exit /b 1
)

if not exist "node_modules\embedded-postgres" (
  echo.
  echo  [1/2] Pehli baar setup ho raha hai, 3-5 minute lagenge. Internet chalu rakhein...
  call npm install
  if errorlevel 1 goto fail
)

if not exist "client\dist\index.html" (
  echo.
  echo  [2/2] Website build ho rahi hai...
  call npm run build
  if errorlevel 1 goto fail
)

echo.
echo  Browser kuch second mein khulega: http://localhost:4000
start "" cmd /c "timeout /t 12 >nul & start http://localhost:4000"
call npm run local:demo
pause
exit /b 0

:fail
echo.
echo  Kuch galat hua. Upar ka error screenshot lekar bhej dein.
pause
exit /b 1
