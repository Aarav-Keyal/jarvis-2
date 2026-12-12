@echo off
title J.A.R.V.I.S. 2.0 — Worldwide Remote Laptop Bridge
color 0E
cd /d "%~dp0.."

echo ============================================================
echo   J.A.R.V.I.S. 2.0 — REMOTE LAPTOP TUNNEL (CLOUDFLARE)
echo ============================================================
echo This creates a secure temporary HTTPS link to your laptop so
echo your iPad Air or Android APK can run Laptop Ops worldwide!
echo.

if not exist "services\laptop_agent\.env" (
    echo [SECURITY NOTICE] services\laptop_agent\.env not found!
    echo Before sharing a remote tunnel URL, copy .env.example to .env and set JARVIS_PC_TOKEN.
    echo.
)

netstat -aon | findstr ":8000" | findstr "LISTENING" >nul 2>nul
if errorlevel 1 (
    echo [TIP] Port 8000 is not listening yet. Launch Start_JARVIS_2.0_Complete.bat first!
    echo.
)

where cloudflared >nul 2>nul
if errorlevel 1 (
    echo Installing Cloudflare Tunnel via winget...
    winget install --id Cloudflare.cloudflared -e --accept-source-agreements --accept-package-agreements
)

echo.
echo Starting tunnel to http://127.0.0.1:8000 ...
echo Copy the https://....trycloudflare.com URL below into:
echo   Settings ^> Windows Laptop Agent URL ^(or re-scan Pairing QR^)
echo.
cloudflared tunnel --url http://127.0.0.1:8000
pause
