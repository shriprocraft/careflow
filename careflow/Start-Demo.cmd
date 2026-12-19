@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>&1
if errorlevel 1 (
  echo Install Node.js 24 LTS with npm, then run this launcher again.
  pause
  exit /b 1
)
echo Careflow hospital workspace - temporary demonstration with fictional data.
echo Use http://127.0.0.1:3000 after the server is ready.
if not exist node_modules\.bin\prisma.cmd (
  call npm ci
  if errorlevel 1 goto failure
)
call npm run demo
if errorlevel 1 goto failure
exit /b 0
:failure
echo The demo could not start. See README.md for requirements and troubleshooting.
pause
exit /b 1
