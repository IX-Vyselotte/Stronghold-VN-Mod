@echo off
setlocal EnableExtensions
title Stronghold Protocol - project size cleanup

rem Superseded by cleanup-safe.bat / tools/project-size.mjs, which this file now delegates
rem to. The old version aborted unless the three current APK copies existed with identical
rem SHA-256 hashes, and only cleaned the full build; the scanner tolerates missing copies,
rem handles lite as well, and never removes the kept APK triple (root, latest, final).
rem Usage: cleanup-project-size.bat [/dry] [/apply] [/yes]

set "ROOT=%~dp0"
cd /d "%ROOT%"

set "ARGS="
:args
if "%~1"=="" goto :args_done
if /i "%~1"=="/dry" (shift & goto :args)
if /i "%~1"=="/apply" (set "ARGS=%ARGS% --apply" & shift & goto :args)
if /i "%~1"=="/yes" (set "ARGS=%ARGS% --yes" & shift & goto :args)
echo [size] ERROR: unknown option %~1. Use [/dry] [/apply] [/yes].
exit /b 1
:args_done

where node >nul 2>nul
if errorlevel 1 goto :node_missing

node tools\project-size.mjs %ARGS%
exit /b %ERRORLEVEL%

:node_missing
echo [size] ERROR: node was not found on PATH.
exit /b 1
