# Avvia Diree: verifica/compila il frontend, salva una copia di sicurezza dei
# dati, avvia il server su http://localhost:4000 e apre il browser.
# Lo script e pensato per essere lanciato dal collegamento sul Desktop
# (scripts/avvia.vbs) ma funziona anche a mano:
#   powershell -NoProfile -ExecutionPolicy Bypass -File scripts\avvia.ps1
param(
  [switch]$NoBrowser
)

$ErrorActionPreference = 'Stop'

$projectRoot = Split-Path -Parent $PSScriptRoot
$url = 'http://localhost:4000'
$dataDir = Join-Path $projectRoot 'data'
$dataFile = Join-Path $dataDir 'referti.json'
$backupDir = Join-Path $dataDir 'backups'
$logFile = Join-Path $dataDir 'avvio.log'
$serverWindowTitle = 'Diree server - chiudi questa finestra per fermare'

function Show-Error([string]$message) {
  try {
    $ws = New-Object -ComObject WScript.Shell
    [void]$ws.Popup($message, 0, 'Diree', 16)
  } catch { }
}

function Write-Log([string]$message) {
  try {
    if (-not (Test-Path -LiteralPath $dataDir)) {
      New-Item -ItemType Directory -Force -Path $dataDir | Out-Null
    }
    $line = '[{0}] {1}' -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $message
    Add-Content -LiteralPath $logFile -Value $line -Encoding UTF8
  } catch { }
}

function Test-DireeRunning {
  try {
    $resp = Invoke-WebRequest -Uri "$url/api/referti" -UseBasicParsing -TimeoutSec 2
    return ($resp.StatusCode -eq 200)
  } catch {
    return $false
  }
}

function Open-DireeBrowser {
  if ($NoBrowser) {
    Write-Log 'Browser non aperto (NoBrowser)'
    return
  }
  Start-Process $url
}

try {
  Set-Location -LiteralPath $projectRoot
  Write-Log 'Avvio launcher'

  # Se Diree e gia in esecuzione, apri soltanto il browser.
  if (Test-DireeRunning) {
    Write-Log 'Server gia attivo: apro il browser'
    Open-DireeBrowser
    exit 0
  }

  if (-not (Test-Path -LiteralPath $dataDir)) {
    New-Item -ItemType Directory -Force -Path $dataDir | Out-Null
  }

  # Copia di sicurezza automatica dei dati prima di avviare il server.
  try {
    if (Test-Path -LiteralPath $dataFile) {
      if (-not (Test-Path -LiteralPath $backupDir)) {
        New-Item -ItemType Directory -Force -Path $backupDir | Out-Null
      }
      $stamp = Get-Date -Format 'yyyy-MM-dd_HHmmss'
      $dest = Join-Path $backupDir ('referti-{0}.json' -f $stamp)
      if (-not (Test-Path -LiteralPath $dest)) {
        Copy-Item -LiteralPath $dataFile -Destination $dest
        Write-Log ('Copia di sicurezza creata: {0}' -f $dest)
      }
      # Mantieni solo le 30 copie piu recenti.
      Get-ChildItem -LiteralPath $backupDir -Filter 'referti-*.json' -File |
        Sort-Object Name -Descending |
        Select-Object -Skip 30 |
        Remove-Item -Force -ErrorAction SilentlyContinue
    }
  } catch {
    Write-Log ('Copia di sicurezza non riuscita: {0}' -f $_.Exception.Message)
  }

  $npmExe = $null
  $npmCmd = Get-Command npm.cmd -ErrorAction SilentlyContinue | Select-Object -First 1
  if ($npmCmd) { $npmExe = $npmCmd.Source }

  # Compila il frontend se manca dist/ o se i sorgenti sono piu recenti.
  $distIndex = Join-Path $projectRoot 'dist\index.html'
  $needBuild = -not (Test-Path -LiteralPath $distIndex)
  if (-not $needBuild) {
    $builtAt = (Get-Item -LiteralPath $distIndex).LastWriteTimeUtc
    $inputs = @(
      'src', 'index.html', 'package.json', 'vite.config.ts',
      'tsconfig.json', 'tsconfig.app.json', 'tsconfig.node.json'
    ) | ForEach-Object { Join-Path $projectRoot $_ } | Where-Object { Test-Path -LiteralPath $_ }
    $newer = Get-ChildItem -LiteralPath $inputs -Recurse -File -ErrorAction SilentlyContinue |
      Where-Object { $_.LastWriteTimeUtc -gt $builtAt } |
      Select-Object -First 1
    if ($newer) { $needBuild = $true }
  }

  if ($needBuild) {
    if (-not $npmExe) {
      Show-Error "npm non trovato nel PATH. Installa Node.js 20 o superiore e riprova."
      exit 1
    }
    Write-Log 'Build del frontend in corso'
    $buildLog = Join-Path $dataDir 'build.log'
    $previousEap = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    & $npmExe run build *> $buildLog
    $buildCode = $LASTEXITCODE
    $ErrorActionPreference = $previousEap
    if ($buildCode -ne 0 -or -not (Test-Path -LiteralPath $distIndex)) {
      Write-Log ('Build fallita (codice {0})' -f $buildCode)
      Show-Error ("Build di Diree non riuscita. Dettagli in:`n{0}" -f $buildLog)
      exit 1
    }
    Write-Log 'Build completata'
  }

  $nodeCmd = Get-Command node.exe -ErrorAction SilentlyContinue | Select-Object -First 1
  $nodeExe = if ($nodeCmd) { $nodeCmd.Source } else { 'C:\nvm4w\nodejs\node.exe' }
  if (-not (Test-Path -LiteralPath $nodeExe)) {
    Show-Error "Node.js non trovato. Installa Node.js 20 o superiore e riprova."
    exit 1
  }

  # I dati vivono sempre in <progetto>\data (cartella ignorata da git).
  $env:DIREE_DATA_DIR = $dataDir
  $serverCommand = 'title {0} & cd /d "{1}" & "{2}" --import tsx server/server.ts' -f $serverWindowTitle, $projectRoot, $nodeExe
  Start-Process -FilePath 'cmd.exe' -ArgumentList @('/k', $serverCommand) -WindowStyle Minimized -WorkingDirectory $projectRoot
  Write-Log ('Server avviato; dati in {0}' -f $dataDir)

  # Attendi che il server risponda (fino a ~30 secondi).
  $ready = $false
  for ($i = 0; $i -lt 60; $i++) {
    Start-Sleep -Milliseconds 500
    if (Test-DireeRunning) { $ready = $true; break }
  }

  if ($ready) {
    Write-Log 'Server pronto: apro il browser'
    Open-DireeBrowser
  } else {
    Write-Log 'Server non pronto dopo 30 secondi'
    Show-Error "Diree non risponde su $url.`nControlla la finestra 'Diree server' nella barra delle applicazioni."
  }
} catch {
  Write-Log ('Errore: {0}' -f $_.Exception.Message)
  Show-Error ("Errore durante l'avvio di Diree:`n{0}" -f $_.Exception.Message)
}
