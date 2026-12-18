@echo off
 title DIAUMI 16 — Social & AI
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is required. Install the LTS version from https://nodejs.org/
  pause
  exit /b 1
)
if not exist ".env" (
  copy ".env.example" ".env" >nul
  echo Created .env. AI is optional; add a key later to enable Ask DIAUMI.
)
if not exist "node_modules" (
  echo Installing DIAUMI 16 dependencies for first launch...
  call npm install
  if errorlevel 1 (echo Installation failed. Check internet and retry.&pause&exit /b 1)
)
echo Starting DIAUMI 16...
start "" http://localhost:3000
call npm start
pause
