@echo off
cd /d "%~dp0"
title Simulador de agentes
where node >nul 2>nul
if errorlevel 1 (
  echo Falta Node.js. Instalalo desde https://nodejs.org ^(version 22.13 o mas nueva^) y volve a abrir este archivo.
  goto fin
)
netstat -ano | findstr "127.0.0.1:8777" | findstr "LISTENING" >nul
if not errorlevel 1 (
  echo.
  echo   El puerto 8777 ya esta en uso: el simulador ^(o la version vieja en Python^) ya esta abierto en otra ventana.
  echo   Cerra esa ventana y volve a abrir este archivo, o entra directo a http://localhost:8777
  echo.
  goto fin
)
if not exist node_modules (
  echo Instalando lo necesario ^(solo la primera vez^)...
  call npm install
  if errorlevel 1 goto fin
)
echo Preparando el panel...
call npm run build
if errorlevel 1 goto fin
start "" cmd /c "timeout /t 3 >nul & start http://localhost:8777"
echo.
echo   Deja esta ventana abierta. Para apagarlo, cerrala.
echo.
call npm start
:fin
pause
