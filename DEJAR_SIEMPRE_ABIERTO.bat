@echo off
rem Deja el simulador corriendo en segundo plano, sin ventana, y hace que arranque solo cada vez que iniciás sesión.
rem Para sacarlo: QUITAR_SIEMPRE_ABIERTO.bat
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Falta Node.js. Instalalo desde https://nodejs.org y volve a abrir este archivo.
  goto fin
)
netstat -ano | findstr "127.0.0.1:8777" | findstr "LISTENING" >nul
if not errorlevel 1 (
  echo El puerto 8777 ya esta en uso: cerra la otra ventana del simulador y volve a abrir este archivo.
  goto fin
)
if not exist node_modules call npm install
call npm run build
if errorlevel 1 goto fin
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\instalar-servicio.ps1"
start "" http://localhost:8777
:fin
pause
