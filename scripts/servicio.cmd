@echo off
rem Mantiene el simulador corriendo en segundo plano. Lo lanza la tarea programada "Simulador de agentes".
rem Si el servidor se cae, espera 10 segundos y lo vuelve a levantar. Todo lo que imprime va a simulador.log.
cd /d "%~dp0.."
:otra
echo [%date% %time%] Iniciando simulador >> simulador.log
node node_modules\next\dist\bin\next start -H 127.0.0.1 -p 8777 >> simulador.log 2>&1
echo [%date% %time%] El simulador se detuvo; se reinicia en 10 s >> simulador.log
timeout /t 10 /nobreak >nul
goto otra
