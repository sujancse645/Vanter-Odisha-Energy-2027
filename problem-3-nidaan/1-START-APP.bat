@echo off
cd /d "%~dp0server"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed. Install the LTS version from https://nodejs.org and run this file again.
  pause
  exit /b 1
)
if not exist node_modules (
  echo First run: installing. This needs internet.
  call npm install
  if errorlevel 1 (
    echo Install failed. Check your internet connection and run this file again.
    pause
    exit /b 1
  )
)
start "" cmd /c "timeout /t 4 >nul & start http://localhost:4200"
echo Keep this window open while you use the app. Close it to stop.
call npm start
pause
