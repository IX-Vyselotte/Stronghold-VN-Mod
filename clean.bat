@echo off
title Stronghold Protocol - safe project cleanup

rem SAFE REPLACEMENT: the old clean.bat ran cleanup.ps1 "Plan A", which deleted every
rem APK and every Forge backup. It now delegates to cleanup-safe.bat (dry-run by default;
rem nothing is removed unless /apply is passed there). Kept so existing habits still work.

cd /d "%~dp0"
call "%~dp0cleanup-safe.bat" %*
exit /b %ERRORLEVEL%
