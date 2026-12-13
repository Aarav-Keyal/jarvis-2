@echo off
title J.A.R.V.I.S. 2.0 — Enable Always-On Focus Guardian
color 0B
setlocal EnableDelayedExpansion

cd /d "%~dp0.."
set "REPO_ROOT=%CD%"
set "AGENT_DIR=%REPO_ROOT%\services\laptop_agent"
set "STARTUP_DIR=%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup"
set "SHORTCUT_PATH=%STARTUP_DIR%\JARVIS_AlwaysOn.lnk"

for /f "delims=" %%P in ('where pythonw.exe 2^>nul') do (
    set "PYTHONW_EXE=%%P"
    goto :foundpyw
)
for /f "delims=" %%P in ('where python.exe 2^>nul') do (
    set "PYTHONW_EXE=%%P"
    goto :foundpyw
)

echo [ERROR] Python is not installed or not in PATH!
pause
exit /b 1

:foundpyw
echo [1/3] Resetting Focus Guardian lock flags...
python -c "import sys; sys.path.insert(0, r'%AGENT_DIR%'); from focus_guardian_engine import focus_guardian; focus_guardian.clear_stop_flags_on_boot(); focus_guardian.apply_override('RESUME', 'android_apk', dry_run=True)"

echo [2/3] Creating Windows Startup Shortcut (%SHORTCUT_PATH%)...
powershell -NoProfile -Command "$ws = New-Object -ComObject WScript.Shell; $sc = $ws.CreateShortcut('%SHORTCUT_PATH%'); $sc.TargetPath = '%PYTHONW_EXE%'; $sc.Arguments = 'jarvis_watchdog.py'; $sc.WorkingDirectory = '%AGENT_DIR%'; $sc.WindowStyle = 7; $sc.Description = 'J.A.R.V.I.S. 2.0 Always-On Focus Guardian Watchdog'; $sc.Save()"

echo [3/3] Starting J.A.R.V.I.S. Twin Watchdog Engine...
start "" /MIN "%PYTHONW_EXE%" "%AGENT_DIR%\jarvis_watchdog.py"

echo.
echo [OK] J.A.R.V.I.S. Always-On Focus Guardian is enabled on Windows startup and running now.
echo      To pause or stop it later, use the Android J.A.R.V.I.S. APK remote.
timeout /t 4 >nul
exit /b 0
