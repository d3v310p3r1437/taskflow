# TaskFlow — өдөр тутмын backup (Windows хост).
# DB (pg_dump custom format) + upload volume-ууд (tar.gz), хуучныг автомат цэвэрлэнэ.
# Task Scheduler-ээр өдөр бүр 02:00 цагт дуудна (DEPLOYMENT.md харна уу).
#
# Гараар турших:  powershell -ExecutionPolicy Bypass -File scripts\backup-db.ps1

$ErrorActionPreference = "Stop"

# --- Тохиргоо ---
$RetentionDays = 14                       # хадгалах хоног (30 болгож болно)
$DbContainer   = "taskflow-db"
$DbUser        = "taskflow"
$DbName        = "taskflow"
$UploadsVolume = "taskflow_taskflow_uploads"        # бодит нэр (compose давхар prefix) — docker volume ls-ээр баталгаажуул
$PublicVolume  = "taskflow_taskflow_public_uploads"

# Script хаанаас дуудагдсанаас үл хамааран төслийн үндэс → backups/ хавтас
$ScriptDir  = Split-Path -Parent $MyInvocation.MyCommand.Path
$ProjectDir = Split-Path -Parent $ScriptDir
$BackupDir  = Join-Path $ProjectDir "backups"
$LogFile    = Join-Path $BackupDir "backup.log"

New-Item -ItemType Directory -Force -Path $BackupDir | Out-Null

function Write-Log($msg) {
  $line = "$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')  $msg"
  Write-Output $line
  Add-Content -Path $LogFile -Value $line -Encoding utf8
}

$Stamp = Get-Date -Format "yyyyMMdd_HHmm"

try {
  # --- 1. DB dump ---------------------------------------------------------
  # pg_dump-г container ДОТОР файл руу бичээд docker cp-ээр гаргана.
  # (PowerShell 5.1 нь native process-ийн binary stdout-ыг гэмтээдэг тул
  #  шууд `> file` хийхгүй — энэ арга байтыг бүрэн бүтэн хадгална.)
  $DbFile = Join-Path $BackupDir "taskflow_$Stamp.dump"
  Write-Log "DB backup эхэлж байна..."
  docker exec $DbContainer pg_dump -U $DbUser -d $DbName -F c -f /tmp/taskflow.dump
  if ($LASTEXITCODE -ne 0) { throw "pg_dump амжилтгүй (exit $LASTEXITCODE)" }
  docker cp "${DbContainer}:/tmp/taskflow.dump" $DbFile
  if ($LASTEXITCODE -ne 0) { throw "docker cp амжилтгүй (exit $LASTEXITCODE)" }
  docker exec $DbContainer rm -f /tmp/taskflow.dump | Out-Null
  Write-Log "DB backup OK → $(Split-Path -Leaf $DbFile) ($([math]::Round((Get-Item $DbFile).Length/1KB)) KB)"

  # --- 2. Upload volume-ууд (tar.gz) --------------------------------------
  foreach ($v in @(
    @{ Name = $UploadsVolume; File = "uploads_$Stamp.tar.gz" },
    @{ Name = $PublicVolume;  File = "public_uploads_$Stamp.tar.gz" }
  )) {
    Write-Log "Volume backup: $($v.Name)..."
    docker run --rm -v "$($v.Name):/data:ro" -v "${BackupDir}:/backup" alpine `
      tar czf "/backup/$($v.File)" -C /data .
    if ($LASTEXITCODE -ne 0) { throw "tar амжилтгүй: $($v.Name) (exit $LASTEXITCODE)" }
    Write-Log "Volume backup OK → $($v.File)"
  }

  # --- 3. Хуучныг цэвэрлэх (retention) ------------------------------------
  $cutoff = (Get-Date).AddDays(-$RetentionDays)
  $old = Get-ChildItem $BackupDir -File | Where-Object {
    $_.Name -match '^(taskflow_.*\.dump|uploads_.*\.tar\.gz|public_uploads_.*\.tar\.gz)$' -and
    $_.LastWriteTime -lt $cutoff
  }
  foreach ($f in $old) {
    Remove-Item $f.FullName -Force
    Write-Log "Хуучин backup устгав: $($f.Name)"
  }

  # --- 4. Гадаад хуулбар (OPS-006) -----------------------------------------
  # Зам: $env:TASKFLOW_BACKUP_OFFSITE эсвэл backups\offsite-path.txt-ийн эхний мөр (\\nas\share\taskflow г.м.).
  # Тохируулаагүй бол алгасна. Хуулж чадахгүй бол локал backup хэвээр — exit 2 (Task Scheduler-д харагдана).
  $Offsite = $env:TASKFLOW_BACKUP_OFFSITE
  $OffsiteCfg = Join-Path $BackupDir "offsite-path.txt"
  if (-not $Offsite -and (Test-Path $OffsiteCfg)) { $Offsite = (Get-Content $OffsiteCfg -TotalCount 1).Trim() }
  $offsiteFailed = $false
  if ($Offsite) {
    try {
      if (-not (Test-Path $Offsite)) { throw "зам олдсонгүй: $Offsite" }
      $today = @("taskflow_$Stamp.dump", "uploads_$Stamp.tar.gz", "public_uploads_$Stamp.tar.gz")
      robocopy $BackupDir $Offsite $today /R:3 /W:10 /NP /NJH /NJS | Out-Null
      if ($LASTEXITCODE -ge 8) { throw "robocopy амжилтгүй (exit $LASTEXITCODE)" }
      foreach ($n in $today) {
        if ((Get-Item (Join-Path $Offsite $n)).Length -ne (Get-Item (Join-Path $BackupDir $n)).Length) { throw "хэмжээ таарсангүй: $n" }
      }
      Write-Log "Гадаад хуулбар OK → $Offsite"
      # Гадаад хуулбар локалаас 2 дахин урт хадгална
      $offCut = (Get-Date).AddDays(-2 * $RetentionDays)
      Get-ChildItem $Offsite -File | Where-Object {
        $_.Name -match '^(taskflow_.*\.dump|uploads_.*\.tar\.gz|public_uploads_.*\.tar\.gz)$' -and $_.LastWriteTime -lt $offCut
      } | ForEach-Object { Remove-Item $_.FullName -Force; Write-Log "Гадаад хуучин backup устгав: $($_.Name)" }
    } catch {
      $offsiteFailed = $true
      Write-Log "АНХААРУУЛГА: гадаад хуулбар амжилтгүй — $($_.Exception.Message) (локал backup хэвийн)"
    }
  } else {
    Write-Log "Гадаад хуулбар тохируулаагүй (OPS-006) — алгасав."
  }

  if ($offsiteFailed) {
    Write-Log "ЛОКАЛ BACKUP АМЖИЛТТАЙ, ГАДААД ХУУЛБАР АМЖИЛТГҮЙ (retention $RetentionDays хоног)."
    exit 2
  }
  Write-Log "БҮГД АМЖИЛТТАЙ (retention $RetentionDays хоног)."
  exit 0
}
catch {
  Write-Log "АЛДАА: $($_.Exception.Message)"
  exit 1
}
