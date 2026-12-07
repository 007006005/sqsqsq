@echo off
setlocal EnableDelayedExpansion
chcp 65001 >nul
title Legend_0_the_legend_bot - Token Watcher + Avvio automatico
cd /d "G:\XevBots"

set "XEVBOTS_DIR=G:\XevBots"
set "XEVO_DIR=%XEVBOTS_DIR%\Xevo"
set "DATA_DIR=%XEVO_DIR%\data"
set "TOKEN_FILE=%DATA_DIR%\tokens_2.json"
set "TOKEN_BACKUP_FILE=%DATA_DIR%\tokens_2.backup.json"
set "TOKEN_WATCH_POLL_MS=500"
set "DEDUPE_TOKENS=true"
set "WATCHER_SCRIPT=%XEVBOTS_DIR%\token-watcher.mjs"

where node >nul 2>nul
if errorlevel 1 (
    echo [ERRORE] Node.js non trovato nel PATH. Installa Node.js e riavvia.
    pause
    exit /b 1
)

where npm >nul 2>nul
if errorlevel 1 (
    echo [ERRORE] npm non trovato nel PATH. Installa Node.js/npm e riavvia.
    pause
    exit /b 1
)

if not exist "%WATCHER_SCRIPT%" (
    echo [ERRORE] File watcher non trovato: "%WATCHER_SCRIPT%"
    pause
    exit /b 1
)

if not exist "%DATA_DIR%" (
    echo [CREAZIONE] Creo cartella "%DATA_DIR%"...
    mkdir "%DATA_DIR%"
)

:: Avvia il Token Watcher una sola volta all'avvio del .bat
echo [WATCHER] Avvio Token Watcher su "%TOKEN_FILE%"...
start "Zero Token Watcher" /min cmd /k "cd /d ""%XEVBOTS_DIR%"" && node ""%WATCHER_SCRIPT%"""
timeout /t 1 /nobreak >nul

:loop
cls
echo ======================================================
echo   Legend_0_the_legend_bot - Avvio automatico (npm start + node server)
echo   Watcher attivo su: %TOKEN_FILE%
echo   Chiudi questa finestra per fermare tutto
echo ======================================================
echo.

echo [1/2] Avvio npm start...
start "Legend_0_the_legend_bot - npm start" cmd /c "cd /d ""%XEVBOTS_DIR%"" && npm start"
timeout /t 1 /nobreak >nul

echo [2/2] Avvio node server...
start "Legend_0_the_legend_bot - node server" cmd /c "cd /d ""%XEVBOTS_DIR%"" && node server"

:monitor
timeout /t 2 /nobreak >nul

set "NPM_ALIVE=0"
set "SRV_ALIVE=0"

for /f "tokens=2 delims==" %%P in ('wmic process where "Name='cmd.exe' and CommandLine like '%%npm start%%'" get ProcessId /value 2^>nul') do (
    if not "%%P"=="" set "NPM_ALIVE=1"
)

for /f "tokens=2 delims==" %%P in ('wmic process where "Name='cmd.exe' and CommandLine like '%%node server%%'" get ProcessId /value 2^>nul') do (
    if not "%%P"=="" set "SRV_ALIVE=1"
)

if "%NPM_ALIVE%"=="0" if "%SRV_ALIVE%"=="0" (
    echo.
    echo [WARN] Processi fermati. Riavvio automatico in corso...
    timeout /t 1 /nobreak >nul
    goto loop
)

if "%NPM_ALIVE%"=="0" (
    echo [WARN] Processo 'npm start' terminato. Riavvio...
    start "Legend_0_the_legend_bot - npm start" cmd /c "cd /d ""%XEVBOTS_DIR%"" && npm start"
)

if "%SRV_ALIVE%"=="0" (
    echo [WARN] Processo 'node server' terminato. Riavvio...
    start "Legend_0_the_legend_bot - node server" cmd /c "cd /d ""%XEVBOTS_DIR%"" && node server"
)

goto monitor