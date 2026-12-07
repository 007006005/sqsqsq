@echo off
setlocal EnableDelayedExpansion
chcp 65001 >nul
title Zero Token Watcher - Solo Watcher
cd /d "G:\XevBots"

set "XEVBOTS_DIR=G:\XevBots"
set "DATA_DIR=%XEVO_DIR%\data"
set "TOKEN_FILE=%DATA_DIR%\tokens.json"
set "TOKEN_BACKUP_FILE=%DATA_DIR%\tokens.backup.json"
set "TOKEN_WATCH_POLL_MS=500"
set "DEDUPE_TOKENS=true"
set "WATCHER_SCRIPT=%XEVBOTS_DIR%\token-watcher.mjs"

where node >nul 2>nul
if errorlevel 1 (
    echo [ERRORE] Node.js non trovato nel PATH. Installa Node.js e riavvia.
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

:watcher_loop
cls
echo ======================================================
echo   Zero Token Watcher - Monitoraggio esclusivo attivo
echo   Target: %TOKEN_FILE%
echo   Backup: %TOKEN_BACKUP_FILE%
echo   Chiudi questa finestra per fermare il watcher
echo ======================================================
echo.

node "%WATCHER_SCRIPT%"

echo.
echo [WARN] Il processo del Token Watcher si e' interrotto. Riavvio tra 2 secondi...
timeout /t 2 /nobreak >nul
goto watcher_loop