# Detiene el simulador en segundo plano y borra la tarea programada.
# Uso: powershell -ExecutionPolicy Bypass -File scripts\quitar-servicio.ps1
Stop-ScheduledTask -TaskName "Simulador de agentes" -ErrorAction SilentlyContinue
Unregister-ScheduledTask -TaskName "Simulador de agentes" -Confirm:$false -ErrorAction SilentlyContinue
# Cierra lo que haya quedado de este simulador (solo procesos de esta carpeta)
$raiz = Split-Path -Parent $PSScriptRoot
Get-CimInstance Win32_Process | Where-Object {
  ($_.Name -eq "cmd.exe" -and $_.CommandLine -like "*servicio.cmd*") -or
  ($_.Name -eq "node.exe" -and $_.CommandLine -like "*next*start*8777*")
} | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
Write-Host "Simulador detenido y quitado del inicio de Windows."
