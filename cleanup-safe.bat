@echo off
setlocal EnableExtensions
title Stronghold Protocol - safe project size cleanup

rem Safe cleanup: dry-run by default (report only). Pass /apply to remove the listed
rem regenerable artifacts (the tool prompts first unless /yes is also given).
rem Usage: cleanup-safe.bat [/dry] [/apply] [/yes] [/json]
rem Code, data, runtime art, Forge backups, gamedata snapshots, node_modules and the
rem kept APK copies (root, latest, final) are never removed by this script.

set "ROOT=%~dp0"
cd /d "%ROOT%"

set "ARGS="
:args
if "%~1"=="" goto :args_done
if /i "%~1"=="/dry" (shift & goto :args)
if /i "%~1"=="/apply" (set "ARGS=%ARGS% --apply" & shift & goto :args)
if /i "%~1"=="/yes" (set "ARGS=%ARGS% --yes" & shift & goto :args)
if /i "%~1"=="/json" (set "ARGS=%ARGS% --json" & shift & goto :args)
if /i "%~1"=="/?" goto :usage
echo [size] ERROR: unknown option %~1.
goto :usage_fail
:args_done

where node >nul 2>nul
if errorlevel 1 goto :node_missing

node tools\project-size.mjs %ARGS%
set "RESULT=%ERRORLEVEL%"
if "%~1"=="" pause >nul
exit /b %RESULT%

:usage
echo Usage: cleanup-safe.bat [/dry] [/apply] [/yes] [/json]
echo   /dry     report only, delete nothing (default)
echo   /apply   remove the safe candidates (prompts unless /yes)
echo   /yes     skip the confirmation prompt with /apply
echo   /json    machine-readable report
exit /b 0

:usage_fail
echo [size] Use /? for usage.
exit /b 1

:node_missing
echo [size] ERROR: node was not found on PATH.
exit /b 1
