@echo off
setlocal EnableExtensions
title Build offline Android APK

rem Capture the script directory BEFORE the argument loop: shift also rotates %0, so
rem %~dp0 after shifting points at the first shifted argument (e.g. F:\ for "/preflight").
set "SCRIPT_DIR=%~dp0"

rem Build a signed offline APK from the current checkout. Without /lite or /full it ASKS first:
rem FULL (outfit art + every voice tree) or LITE (no outfits, JP+CN voice only); nothing builds
rem until an answer is given (bare Enter = FULL). The result overwrites apk-output\*.apk in place.
rem Usage: build-android.bat [/lite] [/full] [/rebuild-base] [/install [/serial <adb-id>]] [/preflight] [/create-keystore] [apk-path]
rem Drag an APK onto this file to overwrite that exact path instead of the apk-output default.
rem This launcher replaces build-offline-apk.bat and update-char-alliance-data.mjs (removed):
rem it runs tools\android\preflight.mjs first, then tools\android\build-android.mjs, which
rem recreates the native base when missing (--rebuild-base forces it), stages incrementally,
rem packs, aligns, signs and verifies. Unchanged inputs reuse the last signed APK instead of
rem repacking. The signing keystore (SP_APK_KEYSTORE / .cache\android\debug.keystore) stays a
rem machine-local prerequisite and is never regenerated over an existing file.

set "MODE=full"
set "APK="
set "INSTALL="
set "SERIAL="
set "PREFLIGHT_ONLY="
set "CREATE_KS="
set "REBUILD_BASE="
set "MODE_SET="

:args
if "%~1"=="" goto :args_done
set "ARG=%~1"
if /i "%ARG%"=="/?" goto :usage
if /i "%ARG%"=="/lite" (set "MODE=lite" & set "MODE_SET=1" & shift & goto :args)
if /i "%ARG%"=="/full" (set "MODE=full" & set "MODE_SET=1" & shift & goto :args)
if /i "%ARG%"=="/install" (set "INSTALL=1" & shift & goto :args)
if /i "%ARG%"=="/preflight" (set "PREFLIGHT_ONLY=1" & shift & goto :args)
if /i "%ARG%"=="/create-keystore" (set "CREATE_KS=1" & shift & goto :args)
if /i "%ARG%"=="/rebuild-base" (set "REBUILD_BASE=1" & shift & goto :args)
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
cd /d "%SCRIPT_DIR%"

rem Ask FULL vs LITE before building (skipped when /lite or /full was given, or for /preflight).
if defined MODE_SET goto :variant_done
if defined PREFLIGHT_ONLY goto :variant_done
:ask_variant
set "VARIANT="
set /p "VARIANT=Build FULL (co trang phuc) [F] hay LITE (khong trang phuc) [L]? Nhan Enter = FULL: "
if /i "%VARIANT%"=="l" goto :variant_lite
if /i "%VARIANT%"=="lite" goto :variant_lite
if /i "%VARIANT%"=="2" goto :variant_lite
if /i "%VARIANT%"=="" goto :variant_full
if /i "%VARIANT%"=="f" goto :variant_full
if /i "%VARIANT%"=="full" goto :variant_full
if /i "%VARIANT%"=="1" goto :variant_full
echo [apk] Chon F hoac L.
goto :ask_variant
:variant_lite
set "MODE=lite"
goto :variant_done
:variant_full
set "MODE=full"
:variant_done

if /i "%MODE%"=="lite" (
  if not defined APK set "APK=apk-output\Stronghold-Protocol-Offline-Lite-VN.apk"
  set "FLAGS=--lite"
  set "RESULT=.cache\android\last-build-lite.json"
  set "BUILT=.cache\android\out\stronghold-offline-lite-final.apk"
) else (
  if not defined APK set "APK=apk-output\Stronghold-Protocol-Offline-Full-VN.apk"
  set "FLAGS=--full"
  set "RESULT=.cache\android\last-build.json"
  set "BUILT=.cache\android\out\stronghold-offline-final.apk"
)

if defined INSTALL if not defined SERIAL goto :serial_missing

where node >nul 2>nul
if errorlevel 1 goto :node_missing

set "INSTALL_ARGS="
if defined INSTALL set "INSTALL_ARGS=--install --serial %SERIAL%"
if defined REBUILD_BASE set "INSTALL_ARGS=%INSTALL_ARGS% --rebuild-base"

set "PREFLIGHT_ARGS="
if defined INSTALL set "PREFLIGHT_ARGS=--install --serial %SERIAL%"
if defined CREATE_KS set "PREFLIGHT_ARGS=%PREFLIGHT_ARGS% --create-keystore"
if defined REBUILD_BASE set "PREFLIGHT_ARGS=%PREFLIGHT_ARGS% --rebuild-base"
call node tools\android\preflight.mjs %PREFLIGHT_ARGS%
if errorlevel 1 goto :preflight_failed
if defined PREFLIGHT_ONLY (
  echo [apk] Preflight passed; /preflight requested, nothing was built.
  exit /b 0
)

if /i "%MODE%"=="lite" (
  echo [apk] Building lite offline APK - JP voice with CN fallback.
) else (
  echo [apk] Building full offline APK.
)
call node tools\android\build-android.mjs %FLAGS% %INSTALL_ARGS%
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

for %%F in ("%APK%") do if not exist "%%~dpF" mkdir "%%~dpF"
echo [apk] Replacing %APK% ...
copy /Y "%BUILT%" "%APK%" >nul
if errorlevel 1 goto :copy_failed

echo [apk] Done: %MODE% APK ready at %APK%.
echo [apk] sha256 %APK_SHA%
echo [apk] bytes   %APK_BYTES%
pause
exit /b 0

:resolve_target
for %%F in ("%~1") do set "APK=%%~fF"
exit /b 0

:usage
echo Usage: build-android.bat [/lite] [/full] [/rebuild-base] [/install [/serial ^<adb-id^>]] [/preflight] [/create-keystore] [apk-path]
echo   (no /lite or /full: asks FULL or LITE first; FULL includes outfits + every voice tree, LITE drops outfits and EN/KR/native voice)
echo   /lite    build the small APK: JP voice + CN fallback only, no outfit art (opt-in)
echo   /full    build the complete APK with outfits and every voice tree (default)
echo   /rebuild-base recreate the native v13 base in .cache\android\apk-base-v13 before building
echo   /install install with adb install -r on the explicit device serial
echo   /preflight only run the prerequisite checks (SDK, JDK, keystore, native base), build nothing
echo   /create-keystore create .cache\android\debug.keystore if missing (new key: fresh installs only)
echo   Drag an APK onto this file to overwrite that path instead.
exit /b 0

:usage_fail
echo [apk] Use /? for usage.
pause
exit /b 1

:serial_missing
echo [apk] ERROR: /install needs an explicit device serial: /serial ^<adb-id^>.
pause
exit /b 1

:node_missing
echo [apk] ERROR: node was not found on PATH.
pause
exit /b 1

:build_failed
echo [apk] ERROR: build-android.mjs failed; the existing APK was left untouched.
echo [apk] NOTE: %APK% was NOT rebuilt in this run; if that file exists it is a PREVIOUS build, not a new APK.
pause
exit /b 1

:preflight_failed
echo [apk] ERROR: preflight failed; nothing was built. Fix the FAIL items above and run again.
echo [apk] NOTE: %APK% was NOT rebuilt in this run; if that file exists it is a PREVIOUS build, not a new APK.
pause
exit /b 1

:built_missing
echo [apk] ERROR: build succeeded but %BUILT% is missing.
pause
exit /b 1

:result_failed
echo [apk] ERROR: could not read the signed build result at %RESULT%.
pause
exit /b 1

:copy_failed
echo [apk] ERROR: could not overwrite %APK%.
pause
exit /b 1
