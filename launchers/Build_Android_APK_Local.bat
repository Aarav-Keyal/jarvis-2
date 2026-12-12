@echo off
title J.A.R.V.I.S. 2.0 (Mark II) — Local Android APK Builder
color 0A
setlocal EnableDelayedExpansion

cd /d "%~dp0.."
set "REPO_ROOT=%CD%"
set "HUD_DIR=%REPO_ROOT%\apps\hud"
set "OUT_APK=%REPO_ROOT%\launchers\JARVIS-2.0-Mark-II.apk"

echo ============================================================
echo   J.A.R.V.I.S. 2.0 (MARK II) — NATIVE ANDROID APK BUILDER
echo ============================================================
echo.

where node >nul 2>nul
if errorlevel 1 (
    echo [ERROR] Node.js is required. Install Node 20+ from nodejs.org.
    pause
    exit /b 1
)

where java >nul 2>nul
if errorlevel 1 (
    echo [ERROR] Java 17 JDK is not installed locally.
    echo You can either:
    echo   1^) Install Eclipse Temurin JDK 17 + Android Studio SDK, OR
    echo   2^) Push to GitHub and download JARVIS-2.0-Mark-II.apk from GitHub Actions!
    pause
    exit /b 1
)

if not defined ANDROID_HOME if not defined ANDROID_SDK_ROOT (
    if exist "%LOCALAPPDATA%\Android\Sdk" (
        set "ANDROID_HOME=%LOCALAPPDATA%\Android\Sdk"
        set "ANDROID_SDK_ROOT=%LOCALAPPDATA%\Android\Sdk"
    ) else (
        echo [ERROR] Android SDK not found ^(set ANDROID_HOME or install Android Studio^).
        pause
        exit /b 1
    )
)

echo [1/4] Installing HUD dependencies & running typecheck...
pushd "%HUD_DIR%"
if not exist "node_modules" call npm.cmd install
call npm.cmd run typecheck
if errorlevel 1 (
    popd
    pause
    exit /b 1
)

echo [2/4] Building HUD production bundle & syncing Capacitor Android...
call npm.cmd run cap:sync
if errorlevel 1 (
    popd
    pause
    exit /b 1
)

echo [3/4] Compiling Android Debug APK with Gradle...
cd android
call gradlew.bat assembleDebug --no-daemon
if errorlevel 1 (
    popd
    pause
    exit /b 1
)

echo [4/4] Exporting APK to launchers\JARVIS-2.0-Mark-II.apk...
copy /Y "app\build\outputs\apk\debug\app-debug.apk" "%OUT_APK%" >nul
popd

echo.
echo [SUCCESS] APK ready at:
echo   %OUT_APK%
echo.
echo To install via USB debugging: adb install -r "%OUT_APK%"
pause
exit /b 0
