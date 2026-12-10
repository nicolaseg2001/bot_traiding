@echo off
rem Apaga el simulador en segundo plano y lo saca del inicio de Windows.
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\quitar-servicio.ps1"
pause
