# Turno noche: Claude revisa las operaciones y deja propuestas en reportes/mejoras.md. No aplica nada.
#   npm run noche                 lo corre una vez, ahora
#   npm run noche -- -Programar   lo deja programado todas las noches a las 02:00 (la PC tiene que estar prendida)
#   npm run noche -- -Quitar      lo saca
param([switch]$Programar, [switch]$Quitar)
$ErrorActionPreference = 'Stop'
$raiz = Split-Path $PSScriptRoot -Parent
$tarea = 'MesaDeAgentes-TurnoNoche'

if ($Quitar) { Unregister-ScheduledTask -TaskName $tarea -Confirm:$false; Write-Host 'Listo: turno noche quitado.'; exit }
if ($Programar) {
  $a = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument "-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$PSCommandPath`"" -WorkingDirectory $raiz
  $c = New-ScheduledTaskSettingsSet -StartWhenAvailable -ExecutionTimeLimit (New-TimeSpan -Minutes 30) -MultipleInstances IgnoreNew
  Register-ScheduledTask -TaskName $tarea -Action $a -Trigger (New-ScheduledTaskTrigger -Daily -At '02:00') -Settings $c -Force | Out-Null
  Write-Host 'Listo: corre todas las noches a las 02:00.'
  exit
}

Set-Location $raiz
$claude = (Get-Command claude -ErrorAction SilentlyContinue).Source
if (-not $claude) { $claude = Join-Path $env:USERPROFILE '.local\bin\claude.exe' }
if (-not (Test-Path $claude)) { throw 'No encuentro Claude Code en esta PC.' }
New-Item -ItemType Directory -Force (Join-Path $raiz 'reportes') | Out-Null
# Permisos justos: leer, correr el informe y las pruebas, y escribir un solo archivo. Lo que no está en la lista se rechaza.
$ErrorActionPreference = 'Continue' # en PowerShell 5.1 un aviso de claude por stderr cortaría el script
$pedido = 'Lee scripts/turno-noche.md y hace exactamente lo que dice.'
& $claude -p $pedido --max-budget-usd 2 --permission-mode manual `
  --allowedTools 'Read' 'Glob' 'Grep' 'Bash(npm run informe)' 'Bash(npm run informe *)' 'Bash(npm run pruebas)' 'Edit(/reportes/mejoras.md)' 'Write(/reportes/mejoras.md)' `
  --disallowedTools 'Read(/.env*)' 'WebFetch' 'WebSearch' *>> (Join-Path $raiz 'reportes\turno-noche.log')
exit $LASTEXITCODE
