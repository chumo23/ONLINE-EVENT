@echo off
setlocal
title Snow Town
cd /d "%~dp0"
rem ------------------------------------------------------------------
rem  Snow Town: double-click to run everything on this computer.
rem  Starts the database and voice server (in their own minimized
rem  windows), updates packages and the database, builds the site,
rem  then opens http://localhost:4173 in your browser.
rem  To stop: close this window and the "Snow Town - ..." windows.
rem ------------------------------------------------------------------

where node >nul 2>&1 || goto no_node
where pnpm >nul 2>&1 || call corepack enable
where pnpm >nul 2>&1 || goto no_pnpm

if not exist ".env" goto no_env

rem Already running? Just open the browser.
node scripts\port.mjs check 4173
if not errorlevel 1 (
  echo Snow Town is already running. Opening the browser...
  start "" http://localhost:4173
  exit /b 0
)

echo.
echo [1/5] Installing / updating packages...
call pnpm install
if errorlevel 1 goto fail

echo.
rem DATA_BACKEND=firebase in .env: data lives in Firebase, no local PostgreSQL.
findstr /b /i /c:"DATA_BACKEND=firebase" ".env" >nul
if not errorlevel 1 (
  echo [2/5] Data is stored in Firebase: no local database needed.
  goto livekit
)
echo [2/5] Starting the database...
node scripts\port.mjs check 5432
if not errorlevel 1 goto db_ready
start "Snow Town - database" /min cmd /k pnpm db
node scripts\port.mjs wait 5432 30
if not errorlevel 1 goto db_ready
echo The database did not start. Look at the "Snow Town - database" window for the reason.
goto fail
:db_ready
echo Database is running.

echo.
echo [3/5] Updating the database tables...
call pnpm --filter @ves/server db:deploy
if errorlevel 1 goto fail

:livekit
echo.
echo [4/5] Starting voice and video (LiveKit)...
node scripts\port.mjs check 7880
if not errorlevel 1 goto lk_ready
if exist "%USERPROFILE%\.local\bin\livekit-server.exe" (
  start "Snow Town - voice" /min "%USERPROFILE%\.local\bin\livekit-server.exe" --dev
  echo LiveKit started.
) else (
  echo LiveKit not found: the game works, only voice/video is off.
)
:lk_ready

echo.
echo [5/5] Building and starting Snow Town (about a minute)...
echo When it is ready, your browser opens http://localhost:4173 by itself.
echo Admin panel: http://localhost:4173/admin
echo Keep this window open. Close it to stop Snow Town.
echo.
start "" /b node scripts\port.mjs open 4173 http://localhost:4173 300
call pnpm share
goto end

:no_node
echo Node.js is not installed. Get the LTS version from https://nodejs.org and run this again.
goto fail
:no_pnpm
echo pnpm could not be enabled. Open a terminal as administrator and run: corepack enable
goto fail
:no_env
copy ".env.example" ".env" >nul
echo A new .env file was created from .env.example.
echo Fill it in (DATABASE_URL, JWT_SECRET, ADMIN_EMAILS, SMTP_...), save, then run this again.
notepad ".env"
goto fail

:fail
echo.
echo Something went wrong (see the messages above).
pause
exit /b 1
:end
pause
