@echo off
cd /d "%~dp0"
title Simulador de agentes
where py >nul 2>nul
if not errorlevel 1 (
  py -3 agentes.py
  goto fin
)
python agentes.py
if errorlevel 9009 echo Falta Python. Instalalo desde https://www.python.org/downloads/ y marca "Add python.exe to PATH".
:fin
pause
