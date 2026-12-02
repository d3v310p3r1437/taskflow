# TaskFlow — backup сэргээх туршилт (OPS-006). Сар бүр (эсвэл backup-ын тохиргоо өөрчлөгдсөний дараа) ажиллуулна.
# Хамгийн сүүлийн backups\taskflow_*.dump-ийг ТҮР postgres:16 container-т (порт нээхгүй) сэргээж,
# гол хүснэгтүүдийн мөрийн тоог production-тэй тулгана. Production-д юу ч бичихгүй (зөвхөн count).
# Upload архивуудын бүрэн бүтэн байдлыг (tar -tzf) мөн шалгана.
#
# Ажиллуулах:  powershell -ExecutionPolicy Bypass -File scripts\restore-test.ps1 [-Dump backups\taskflow_YYYYMMDD_HHMM.dump]

param([string]$Dump)

# Native tools (docker) write progress to stderr; failures are caught via $LASTEXITCODE below.
$ErrorActionPreference = "Continue"
$ScriptDir  = Split-Path -Parent $MyInvocation.MyCommand.Path
$ProjectDir = Split-Path -Parent $ScriptDir
$BackupDir  = Join-Path $ProjectDir "backups"
$LogFile    = Join-Path $BackupDir "backup.log"
$Container  = "taskflow-restore-test"
$ProdDb     = "taskflow-db"
$Tables     = @("organizations", "users", "employee_profiles", "tasks", "annual_leave_requests", "schedule_entries", "audit_logs")

function Write-Log($msg) {
  $line = "$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')  [restore-test] $msg"
  Write-Output $line
  Add-Content -Path $LogFile -Value $line -Encoding utf8
}

if (-not $Dump) {
  $latest = Get-ChildItem $BackupDir -Filter "taskflow_*.dump" | Sort-Object LastWriteTime -Descending | Select-Object -First 1
  if (-not $latest) { Write-Log "АЛДАА: backup олдсонгүй"; exit 1 }
  $Dump = $latest.FullName
}
$started = Get-Date
$failed = $false
try {
  Write-Log "Эхэлж байна: $(Split-Path -Leaf $Dump)"
  cmd /c "docker rm -f $Container >nul 2>&1"
  docker run -d --name $Container -e POSTGRES_PASSWORD=restore-test -e POSTGRES_USER=taskflow -e POSTGRES_DB=taskflow postgres:16 | Out-Null
  if ($LASTEXITCODE -ne 0) { throw "түр container асаасангүй" }
  $ready = $false
  for ($i = 0; $i -lt 60; $i++) {
    cmd /c "docker exec $Container pg_isready -U taskflow -d taskflow >nul 2>&1"
    if ($LASTEXITCODE -eq 0) { $ready = $true; break }
    Start-Sleep -Seconds 1
  }
  if (-not $ready) { throw "түр DB бэлэн болсонгүй" }
  # pg_isready can pass during the image's init restart — give it a moment and re-check
  Start-Sleep -Seconds 3

  docker cp $Dump "${Container}:/tmp/restore.dump"
  if ($LASTEXITCODE -ne 0) { throw "docker cp амжилтгүй" }
  # Roles (taskflow_app) do not exist in the throwaway DB — skip ownership/grants, keep data + schema.
  docker exec $Container pg_restore -U taskflow -d taskflow --no-owner --no-privileges --exit-on-error /tmp/restore.dump
  if ($LASTEXITCODE -ne 0) { throw "pg_restore амжилтгүй (exit $LASTEXITCODE)" }

  $mismatch = @()
  foreach ($t in $Tables) {
    $restored = (docker exec $Container psql -U taskflow -d taskflow -Atc "select count(*) from $t").Trim()
    $prod = (docker exec $ProdDb sh -c "psql -U `"`$POSTGRES_USER`" -d `"`$POSTGRES_DB`" -Atc 'select count(*) from $t'").Trim()
    Write-Log ("{0,-24} restored={1,-8} production={2}" -f $t, $restored, $prod)
    # Production may have grown since the dump; fewer rows than restored means something is off.
    if ([int]$restored -gt [int]$prod -or [int]$restored -eq 0 -and [int]$prod -gt 0) { $mismatch += $t }
  }
  if ($mismatch.Count) { throw "мөрийн тоо сэжигтэй: $($mismatch -join ', ')" }

  # Upload archives: readable gzip/tar listing
  foreach ($arc in @("uploads_", "public_uploads_")) {
    $f = Get-ChildItem $BackupDir -Filter "$arc*.tar.gz" | Sort-Object LastWriteTime -Descending | Select-Object -First 1
    if ($f) {
      docker run --rm -v "${BackupDir}:/backup:ro" alpine tar -tzf "/backup/$($f.Name)" | Out-Null
      if ($LASTEXITCODE -ne 0) { throw "архив уншигдсангүй: $($f.Name)" }
      Write-Log "Архив OK: $($f.Name)"
    }
  }
  Write-Log "АМЖИЛТТАЙ ($([int]((Get-Date) - $started).TotalSeconds) с)"
} catch {
  $failed = $true
  Write-Log "АЛДАА: $($_.Exception.Message)"
} finally {
  cmd /c "docker rm -f $Container >nul 2>&1"
}
if ($failed) { exit 1 } else { exit 0 }
