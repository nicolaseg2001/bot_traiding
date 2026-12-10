# Registra la tarea programada "Simulador de agentes": arranca el simulador sin ventana cada vez que iniciás sesión.
# Uso: powershell -ExecutionPolicy Bypass -File scripts\instalar-servicio.ps1
$raiz = Split-Path -Parent $PSScriptRoot
$cmd = Join-Path $PSScriptRoot "servicio.cmd"
$accion = New-ScheduledTaskAction -Execute "conhost.exe" -Argument "--headless cmd.exe /c `"$cmd`"" -WorkingDirectory $raiz
$disparo = New-ScheduledTaskTrigger -AtLogOn -User $env:USERNAME
$ajustes = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit ([TimeSpan]::Zero) `
  -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1) -MultipleInstances IgnoreNew
Register-ScheduledTask -TaskName "Simulador de agentes" -Action $accion -Trigger $disparo -Settings $ajustes `
  -Description "Mesa de agentes (simulado) en http://localhost:8777" -Force | Out-Null
Start-ScheduledTask -TaskName "Simulador de agentes"
Write-Host "Listo: el simulador queda corriendo en http://localhost:8777 y arranca solo al iniciar sesion."
