@echo off
setlocal EnableDelayedExpansion
chcp 65001 >nul
cd /d "%~dp0"

:loop
cls
echo ======================================================
echo   Legend_0_the_legend_bot - Avvio automatico (npm start + node server)
echo   Chiudi questa finestra per fermare tutto
echo ======================================================
echo.

echo [1/2] Avvio npm start...
start "Legend_0_the_legend_bot - npm start" cmd /c "cd /d ""%~dp0"" && npm start"
timeout /t 1 /nobreak >nul

echo [2/2] Avvio node server...
start "Legend_0_the_legend_bot - node server" cmd /c "cd /d ""%~dp0"" && node server"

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
    start "Legend_0_the_legend_bot - npm start" cmd /c "cd /d ""%~dp0"" && npm start"
)

if "%SRV_ALIVE%"=="0" (
    echo [WARN] Processo 'node server' terminato. Riavvio...
    start "Legend_0_the_legend_bot - node server" cmd /c "cd /d ""%~dp0"" && node server"
)

goto monitor
