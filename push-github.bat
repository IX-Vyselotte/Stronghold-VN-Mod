@echo off
chcp 65001 >nul
setlocal EnableExtensions
title Push data/config to GitHub
rem Day thay doi du lieu/cau hinh len GitHub bang HTTPS. Chay: dup chuot file nay (hien lua chon/nhap URL),
rem hoac: push-github.bat --url https://github.com/<owner>/<repo>.git --yes
rem Chi tiet/logic nam trong tools\push-github.mjs (CONFIG o dau file de sua danh sach loai tru/giu ban remote).
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 goto :nonode
where git >nul 2>nul
if errorlevel 1 goto :nogit

node tools\push-github.mjs %*
set "EXITCODE=%ERRORLEVEL%"
if "%~1"=="" pause
exit /b %EXITCODE%

:nonode
echo.
echo Khong tim thay Node.js tren PATH. Cai Node.js 22+ roi chay lai file nay.
echo Node.js not found. Install Node.js 22+ and run this file again.
pause
exit /b 1

:nogit
echo.
echo Khong tim thay Git tren PATH. Cai Git for Windows roi chay lai file nay.
echo Git not found. Install Git for Windows and run this file again.
pause
exit /b 1
