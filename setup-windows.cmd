@echo off
rem Double-click to install and set up the plugin on Windows.
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 goto nonode
node install.js --setup
goto end
:nonode
echo Node.js 22 or later is required. Opening the download page...
echo Install it, then run this file again.
start "" https://nodejs.org/en/download
:end
echo.
pause
