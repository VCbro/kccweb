@echo off
chcp 65001 >nul
cd /d "%~dp0"
where node >nul 2>nul || (echo Node.js install karein: https://nodejs.org & pause & exit /b 1)
echo Exe ban raha hai, 1-2 minute...
call npm install --no-audit --no-fund
node build.mjs
if errorlevel 1 (echo Error aaya, screenshot bhejein. & pause & exit /b 1)
echo.
echo Naya exe taiyar: dist\KCC-Vehicles\KCC-Vehicles.exe
start "" "dist\KCC-Vehicles"
pause
