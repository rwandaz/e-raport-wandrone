@echo off
setlocal
cd /d "%~dp0.."
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js belum terpasang di Windows. Pasang Node.js v24+ terlebih dahulu.
  pause
  exit /b 1
)
if exist "%~dp0node_modules\electron\cli.js" (
  start "" /b node "%~dp0node_modules\electron\cli.js" "%~dp0electron-main.cjs"
  exit /b 0
)
start "" /b node "%~dp0server.mjs"
timeout /t 2 /nobreak >nul
where msedge >nul 2>nul
if %errorlevel%==0 (
  start "" msedge --app="http://127.0.0.1:4820/" --start-maximized
  exit /b 0
)
start "" "http://127.0.0.1:4820/"
