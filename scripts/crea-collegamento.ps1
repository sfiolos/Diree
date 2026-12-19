# Crea (o aggiorna) il collegamento "Diree" sul Desktop dell'utente.
# Eseguire una volta dopo aver clonato il progetto:
#   powershell -NoProfile -ExecutionPolicy Bypass -File scripts\crea-collegamento.ps1
$ErrorActionPreference = 'Stop'

$scriptsDir = $PSScriptRoot
$projectRoot = Split-Path -Parent $scriptsDir
$desktop = [Environment]::GetFolderPath('Desktop')
$vbs = Join-Path $scriptsDir 'avvia.vbs'
$icon = Join-Path $scriptsDir 'diree.ico'
$lnkPath = Join-Path $desktop 'Diree.lnk'

$ws = New-Object -ComObject WScript.Shell
$lnk = $ws.CreateShortcut($lnkPath)
$lnk.TargetPath = Join-Path $env:SystemRoot 'System32\wscript.exe'
$lnk.Arguments = '"' + $vbs + '"'
$lnk.WorkingDirectory = $projectRoot
$lnk.IconLocation = $icon + ',0'
$lnk.Description = 'Avvia Diree e apri il browser'
$lnk.Save()

Write-Output ('Collegamento creato: ' + $lnkPath)
