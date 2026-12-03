@echo off
setlocal
cd /d "%~dp0backend"
if exist "%~dp0node\node.exe" set "PATH=%~dp0node;%PATH%"
where node.exe >nul 2>nul || goto :missing
where npm.cmd >nul 2>nul || goto :missing
node -e "const [a,b]=process.versions.node.split('.').map(Number);process.exit(a>22 || a===22 && b>=13 ? 0 : 1)" || goto :missing
if not exist node_modules\.campus-installed (
  call npm.cmd install || goto :failed
  type nul >node_modules\.campus-installed
)
node src/setup.js || goto :failed
if not exist pgdata (
  node --env-file=.env --input-type=module -e "process.exit(process.env.DATABASE_URL ? 1 : 0)"
  if not errorlevel 1 (
    call npm.cmd run db:init || goto :failed
  )
)
call npm.cmd start || goto :failed
exit /b 0
:missing
echo Node.js 22.13+ required. See README.md for portable ZIP instructions.
:failed
pause
exit /b 1
