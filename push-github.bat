@echo off
chcp 65001 >nul
setlocal EnableExtensions
title Push data/config to GitHub
rem Day thay doi du lieu/cau hinh len GitHub bang HTTPS. Chay: dup chuot file nay (hien o nhap URL de dan bang Ctrl+V),
rem hoac: push-github.bat --url https://github.com/<owner>/<repo>.git --yes
rem URL do nguoi dung tu dan vao o nhap roi kiem tra lai truoc khi bam OK. Script KHONG tu doc clipboard.
rem Chi tiet/logic nam trong tools\push-github.mjs (CONFIG o dau file de sua danh sach loai tru/giu ban remote).
rem Ban staged bi che mo dia chi API/host cua du an (CONFIG.apiHosts/apiHostEnvVars) truoc khi day; file tren dia giu nguyen. Them domain: --api-host <domain>.
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 goto :nonode
where git >nul 2>nul
if errorlevel 1 goto :nogit

rem --- O nhap URL de nguoi dung tu dan (chi khi chay khong doi so, vd dup chuot) ---
rem Cua so console hay khong nhan duoc Ctrl+V dan tu clipboard, nen dung o nhap Windows chuan:
rem dan bang Ctrl+V/chuot phai ngay trong o, sua duoc chu truoc khi bam OK. De trong/Cancel = giu luong cu.
set "INPUT_URL="
if "%~1" neq "" goto :runargs
for /f "usebackq delims=" %%U in (`powershell -NoProfile -NonInteractive -STA -Command "Add-Type -AssemblyName Microsoft.VisualBasic; $u=[Microsoft.VisualBasic.Interaction]::InputBox('Dan URL HTTPS cua repo GitHub bang Ctrl+V (hoac go tay), kiem tra lai roi bam OK. De trong roi OK = dung remote hien tai, khong doi URL.','push-github - nhap URL',''); if($u){Write-Output $u.Trim().Trim([char]34,[char]39)}" 2^>nul`) do if not defined INPUT_URL set "INPUT_URL=%%U"
if not defined INPUT_URL goto :runplain
goto :runurl

:runargs
node tools\push-github.mjs %*
goto :done

:runurl
node tools\push-github.mjs --url "%INPUT_URL%"
goto :done

:runplain
echo.
echo Neu duoc hoi URL o buoc duoi: bam vao cua so nay, dan URL bang Ctrl+V hoac chuot phai, kiem tra lai roi Enter.
node tools\push-github.mjs

:done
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
