@echo off
setlocal EnableExtensions
title Build offline Android APK

rem Build a signed offline APK from the current checkout. Default: lite (JP voice + CN fallback).
rem Usage: update-apk-data.bat [/lite] [/full] [/install [/serial <adb-id>]] [apk-path]
rem Drag an APK onto this file to overwrite that exact path instead of the default one.

set "MODE=lite"
set "APK="
set "INSTALL="
set "SERIAL="

:args
if "%~1"=="" goto :args_done
set "ARG=%~1"
if /i "%ARG%"=="/?" goto :usage
if /i "%ARG%"=="/lite" (set "MODE=lite" & shift & goto :args)
if /i "%ARG%"=="/full" (set "MODE=full" & shift & goto :args)
if /i "%ARG%"=="/install" (set "INSTALL=1" & shift & goto :args)
if /i "%ARG%"=="/serial" goto :take_serial
if /i "%ARG:~0,8%"=="/serial:" (
  set "SERIAL=%ARG:~8%"
  shift
  goto :args
)
if "%ARG:~0,1%"=="/" (
  echo [apk] ERROR: unknown option %ARG%.
  goto :usage_fail
)
if not defined APK call :resolve_target "%ARG%"
shift
goto :args

:take_serial
rem Keep the shift outside a parenthesized block: %~1 there would expand before the shift.
shift
if "%~1"=="" goto :serial_missing
set "SERIAL=%~1"
shift
goto :args

:args_done
cd /d "%~dp0"

if /i "%MODE%"=="lite" (
  if not defined APK set "APK=Stronghold-Protocol-Offline-Lite-VN.apk"
  set "FLAGS=--lite"
  set "RESULT=.cache\android\last-build-lite.json"
  set "BUILT=.cache\android\out\stronghold-offline-lite-final.apk"
) else (
  if not defined APK set "APK=Stronghold-Protocol-Offline-Full-VN.apk"
  set "FLAGS="
  set "RESULT=.cache\android\last-build.json"
  set "BUILT=.cache\android\out\stronghold-offline-final.apk"
)

if defined INSTALL if not defined SERIAL goto :serial_missing

where node >nul 2>nul
if errorlevel 1 goto :node_missing

set "INSTALL_ARGS="
if defined INSTALL set "INSTALL_ARGS=--install --serial %SERIAL%"

if /i "%MODE%"=="lite" (
  echo [apk] Building lite offline APK - JP voice with CN fallback.
) else (
  echo [apk] Building full offline APK.
)
call node tools\android\build-apk.mjs %FLAGS% %INSTALL_ARGS%
if errorlevel 1 goto :build_failed

if not exist "%BUILT%" goto :built_missing

set "INFO=.cache\android\last-copy-info.txt"
node -e "const fs=require('fs');const r=JSON.parse(fs.readFileSync(process.argv[1],'utf8'));if(!r.ok)throw new Error('last build is not ok');fs.writeFileSync(process.argv[2],r.sha256+' '+r.apkBytes)" "%RESULT%" "%INFO%"
if errorlevel 1 goto :result_failed

set "APK_INFO="
set /p APK_INFO=<"%INFO%"
del /f /q "%INFO%" >nul 2>nul
for /f "tokens=1,2" %%A in ("%APK_INFO%") do (
  set "APK_SHA=%%A"
  set "APK_BYTES=%%B"
)

echo [apk] Replacing %APK% ...
copy /Y "%BUILT%" "%APK%" >nul
if errorlevel 1 goto :copy_failed

echo [apk] Done: %MODE% APK ready at %APK%.
echo [apk] sha256 %APK_SHA%
echo [apk] bytes   %APK_BYTES%
exit /b 0

:resolve_target
for %%F in ("%~1") do set "APK=%%~fF"
exit /b 0

:usage
echo Usage: update-apk-data.bat [/lite] [/full] [/install [/serial ^<adb-id^>]] [apk-path]
echo   /lite    build the small APK: JP voice + CN fallback (default)
echo   /full    build the original APK with EN / KR / native voice as well
echo   /install install with adb install -r on the explicit device serial
echo   Drag an APK onto this file to overwrite that path instead.
exit /b 0

:usage_fail
echo [apk] Use /? for usage.
exit /b 1

:serial_missing
echo [apk] ERROR: /install needs an explicit device serial: /serial ^<adb-id^>.
exit /b 1

:node_missing
echo [apk] ERROR: node was not found on PATH.
exit /b 1

:build_failed
echo [apk] ERROR: build-apk.mjs failed; the existing APK was left untouched.
exit /b 1

:built_missing
echo [apk] ERROR: build succeeded but %BUILT% is missing.
exit /b 1

:result_failed
echo [apk] ERROR: could not read the signed build result at %RESULT%.
exit /b 1

:copy_failed
echo [apk] ERROR: could not overwrite %APK%.
exit /b 1
