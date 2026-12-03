@echo off
title Stronghold Protocol - Project Cleanup
echo Running Project Cleanup (Plan A)...
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0cleanup.ps1"
echo.
echo Cleanup finished. Press any key to exit.
pause >nul

