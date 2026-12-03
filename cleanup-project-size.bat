@echo off
setlocal EnableExtensions EnableDelayedExpansion
title Stronghold Protocol - project size cleanup

rem Remove only generated, reproducible artifacts. Keeps code, data, art, the
rem current APK copies, the native APK base and every Operator Forge backup.
rem Usage: cleanup-project-size.bat [/dry]

set "ROOT=%~dp0"
cd /d "%ROOT%"

set "DRY="
if /i "%~1"=="/dry" set "DRY=1"

set "APK=%ROOT%Stronghold-Protocol-Offline-Full-VN.apk"
set "LATEST=%ROOT%exports\operator-forge-apk\latest.apk"
set "FINAL=%ROOT%.cache\android\out\stronghold-offline-final.apk"
set "ZIP=%ROOT%Stronghold-Protocol-Offline-Full-VN.zip"
set "EXPORT_DIR=%ROOT%exports\operator-forge-apk"
set "STAGE=%ROOT%.cache\android\apk-build"

echo [size] Stronghold Protocol - generated size cleanup
if defined DRY echo [size] DRY RUN: nothing will be deleted.

for %%F in ("%APK%" "%LATEST%" "%FINAL%") do if not exist "%%~F" (
  echo [size] ERROR: missing %%~F
  echo [size] Nothing was deleted. Restore the missing file and run again.
  goto :fail
)

call :sha256 "%APK%" APK_HASH
if errorlevel 1 goto :fail
call :sha256 "%LATEST%" LATEST_HASH
if errorlevel 1 goto :fail
call :sha256 "%FINAL%" FINAL_HASH
if errorlevel 1 goto :fail

if /i not "%APK_HASH%"=="%LATEST_HASH%" goto :mismatch
if /i not "%APK_HASH%"=="%FINAL_HASH%" goto :mismatch
echo [size] SHA-256 match on all three current APK copies: %APK_HASH%

call :removeFile "%ZIP%" "Stronghold-Protocol-Offline-Full-VN.zip"

for %%F in ("%EXPORT_DIR%\stronghold-offline-*.apk") do if exist "%%~F" (
  call :removeFile "%%~F" "%%~nxF"
)

call :removeDir "%STAGE%" ".cache\android\apk-build"

echo [size] Kept: root APK, exports\operator-forge-apk\latest.apk,
echo [size]        .cache\android\out\stronghold-offline-final.apk,
echo [size]        .cache\android\apk-base-v13 and all Operator Forge backups.
echo [size] Done.
exit /b 0

:mismatch
echo [size] ERROR: the current APK copies have different SHA-256 hashes.
echo [size]   root   : %APK_HASH%
echo [size]   latest : %LATEST_HASH%
echo [size]   final  : %FINAL_HASH%
echo [size] Nothing was deleted.
goto :fail

:removeFile
if not exist "%~1" exit /b 0
if defined DRY (
  echo [size] would remove %~2
) else (
  del /f /q "%~1"
  echo [size] removed %~2
)
exit /b 0

:removeDir
if not exist "%~1" exit /b 0
if defined DRY (
  echo [size] would remove %~2
) else (
  rmdir /s /q "%~1"
  echo [size] removed %~2
)
exit /b 0

:sha256
set "%~2="
for /f "skip=1 tokens=*" %%A in ('certutil -hashfile "%~1" SHA256 2^>nul') do (
  set "LINE=%%A"
  set "LINE=!LINE: =!"
  if not "!LINE:~63,1!"=="" if "!LINE:~64,1!"=="" (
    echo(!LINE!| %SystemRoot%\System32\findstr.exe /r /x "[0-9A-Fa-f]*" >nul
    if not errorlevel 1 if not defined %~2 set "%~2=!LINE!"
  )
)
if not defined %~2 (
  echo [size] ERROR: could not hash %~1
  exit /b 1
)
exit /b 0

:fail
endlocal
exit /b 1
