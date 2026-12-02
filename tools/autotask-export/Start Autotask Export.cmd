@echo off
setlocal
title TranTech Autotask export
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo Node.js isn't installed on this computer.
  echo Install the LTS version from https://nodejs.org, then double-click this file again.
  echo.
  pause
  exit /b 1
)

echo Starting the TranTech Autotask export...
echo Your browser will open. Keep this window open while you export; close it to stop.
echo.
node "%~dp0export-ui.mjs" %*
if errorlevel 1 (
  echo.
  pause
)
