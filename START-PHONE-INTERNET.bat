@echo off
chcp 65001 >nul
title BuildStock - Internet link (phone ke liye)
cd /d "%~dp0"

echo.
echo  Pehle START-WINDOWS.bat chalu hona chahiye (website PC par chal rahi ho).
echo.

if not exist "tools\cloudflared.exe" (
  echo  Pehli baar: Cloudflare tunnel tool download ho raha hai...
  if not exist tools mkdir tools
  curl -L --fail -o "tools\cloudflared.exe" https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-windows-amd64.exe
  if errorlevel 1 (
    echo  Download nahi hua. Internet check karein aur dobara chalayein.
    pause
    exit /b 1
  )
)

echo  ============================================================
echo   Neeche ek link aayega jo aisa dikhega:
echo       https://kuch-shabd-yahan.trycloudflare.com
echo   Wahi link phone mein kholein (mobile data par bhi chalega).
echo   Is window ko band karte hi link band ho jayega.
echo   Har baar naya link banega.
echo  ============================================================
echo.
"tools\cloudflared.exe" tunnel --no-autoupdate --url http://localhost:4000
pause
