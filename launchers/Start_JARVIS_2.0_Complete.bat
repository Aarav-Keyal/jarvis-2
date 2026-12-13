@echo off
title J.A.R.V.I.S. 2.0 (Mark V.1) — Complete Windows 11 Launcher
color 0B
setlocal EnableDelayedExpansion

cd /d "%~dp0.."
set "REPO_ROOT=%CD%"
set "AGENT_DIR=%REPO_ROOT%\services\laptop_agent"
set "HUD_DIR=%REPO_ROOT%\apps\hud"

echo ============================================================
echo    J.A.R.V.I.S. 2.0 (MARK V.1) — FOCUS GUARDIAN + STUDY OS
echo ============================================================
echo.

where python >nul 2>nul
if errorlevel 1 (
    echo [ERROR] Python 3.10+ is not installed or not in PATH!
    pause
    exit /b 1
)

echo [1/7] Checking Python OS Engine dependencies...
python -c "import fastapi, uvicorn, cv2, mss, psutil, PIL, requests, dotenv, pyautogui, pygetwindow, pyperclip" >nul 2>nul
if errorlevel 1 (
    echo Installing Python packages for Laptop Agent...
    python -m pip install --upgrade pip
    python -m pip install -r "%AGENT_DIR%\requirements.txt"
)

echo [2/7] Checking Flagship 3D HUD bundle ^(apps\hud\dist^)...
if not exist "%HUD_DIR%\dist\index.html" (
    where node >nul 2>nul
    if not errorlevel 1 (
        echo Building HUD bundle...
        pushd "%HUD_DIR%"
        if not exist "node_modules" call npm.cmd install
        call npm.cmd run build
        popd
    )
)

echo [3/7] Resetting Watchdog stop flags for active boot...
python -c "import sys; sys.path.insert(0, r'%AGENT_DIR%'); from focus_guardian_engine import focus_guardian; focus_guardian.clear_stop_flags_on_boot()"

echo [4/7] Checking optional Vision Studio ^(port 8010^)...
set "VISION_DIR="
if exist "%REPO_ROOT%\vision_studio\backend\vision_relay.py" set "VISION_DIR=%REPO_ROOT%\vision_studio"
if not defined VISION_DIR if exist "%USERPROFILE%\Desktop\vision_studio\backend\vision_relay.py" set "VISION_DIR=%USERPROFILE%\Desktop\vision_studio"
if not defined VISION_DIR if exist "%USERPROFILE%\Desktop\JARVIS_2.0_Mark_II\backend\vision_relay.py" set "VISION_DIR=%USERPROFILE%\Desktop\JARVIS_2.0_Mark_II"

if defined VISION_DIR (
    netstat -aon | findstr ":8010" | findstr "LISTENING" >nul 2>nul
    if errorlevel 1 (
        start "JARVIS_Vision_Relay" /MIN cmd /c "cd /d "!VISION_DIR!" && python backend\vision_relay.py"
    )
)

echo [5/7] Clearing any stale server on port 8000 and starting Engine...
for /f "tokens=5" %%a in ('netstat -aon ^| findstr ":8000" ^| findstr "LISTENING"') do (
    taskkill /F /PID %%a >nul 2>nul
)
start "JARVIS_2_Engine" /MIN cmd /c "cd /d "%AGENT_DIR%" && python jarvis_laptop_agent.py"

echo [6/7] Starting Twin Always-On Watchdog...
for /f "delims=" %%P in ('where pythonw.exe 2^>nul') do (
    set "PYTHONW_EXE=%%P"
    goto :gotpyw
)
set "PYTHONW_EXE=python"
:gotpyw
start "" /MIN "%PYTHONW_EXE%" "%AGENT_DIR%\jarvis_watchdog.py"

echo [7/7] Waiting for Neural Core on http://127.0.0.1:8000 ...
set /a tries=0
:waitloop
set /a tries+=1
if %tries% gtr 25 goto launchnow
powershell -NoProfile -Command "try { $r = Invoke-WebRequest -UseBasicParsing -Uri 'http://127.0.0.1:8000/api/health' -TimeoutSec 1; if ($r.StatusCode -eq 200) { exit 0 } else { exit 1 } } catch { exit 1 }"
if errorlevel 1 (
    timeout /t 1 /nobreak >nul
    goto waitloop
)

:launchnow
echo.
echo [READY] Launching J.A.R.V.I.S. 2.0 3D Neural HUD...
if exist "C:\Program Files\Google\Chrome\Application\chrome.exe" (
    start "" "C:\Program Files\Google\Chrome\Application\chrome.exe" --app=http://127.0.0.1:8000 --window-size=1360,860
) else if exist "%LOCALAPPDATA%\Google\Chrome\Application\chrome.exe" (
    start "" "%LOCALAPPDATA%\Google\Chrome\Application\chrome.exe" --app=http://127.0.0.1:8000 --window-size=1360,860
) else if exist "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe" (
    start "" "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe" --app=http://127.0.0.1:8000 --window-size=1360,860
) else (
    start "" "http://127.0.0.1:8000"
)

echo.
echo J.A.R.V.I.S. 2.0 (Mark V.1) is running with Always-On Focus Guardian!
timeout /t 3 >nul
exit /b 0
