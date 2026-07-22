#!/bin/sh
# TaskFlow — өдөр тутмын backup (Linux хост).
# DB (pg_dump custom format) + upload volume-ууд (tar.gz), хуучныг автомат цэвэрлэнэ.
# cron-оор өдөр бүр 02:00 цагт дуудна (DEPLOYMENT.md харна уу).
#
# Гараар турших:  sh scripts/backup-db.sh
set -eu

# --- Тохиргоо ---
RETENTION_DAYS=14                       # хадгалах хоног (30 болгож болно)
DB_CONTAINER="taskflow-db"
DB_USER="taskflow"
DB_NAME="taskflow"
UPLOADS_VOLUME="taskflow_taskflow_uploads"        # бодит нэр (compose давхар prefix) — docker volume ls-ээр баталгаажуул
PUBLIC_VOLUME="taskflow_taskflow_public_uploads"

# Script хаанаас дуудагдсанаас үл хамааран төслийн үндэс → backups/ хавтас
SCRIPT_DIR="$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)"
PROJECT_DIR="$(dirname -- "$SCRIPT_DIR")"
BACKUP_DIR="$PROJECT_DIR/backups"
LOG_FILE="$BACKUP_DIR/backup.log"

mkdir -p "$BACKUP_DIR"

log() {
  echo "$(date '+%Y-%m-%d %H:%M:%S')  $1" | tee -a "$LOG_FILE"
}

fail() {
  log "АЛДАА: $1"
  exit 1
}

STAMP="$(date '+%Y%m%d_%H%M')"

# --- 1. DB dump -----------------------------------------------------------
DB_FILE="$BACKUP_DIR/taskflow_$STAMP.dump"
log "DB backup эхэлж байна..."
docker exec "$DB_CONTAINER" pg_dump -U "$DB_USER" -d "$DB_NAME" -F c -f /tmp/taskflow.dump || fail "pg_dump амжилтгүй"
docker cp "$DB_CONTAINER:/tmp/taskflow.dump" "$DB_FILE" || fail "docker cp амжилтгүй"
docker exec "$DB_CONTAINER" rm -f /tmp/taskflow.dump || true
log "DB backup OK → $(basename "$DB_FILE")"

# --- 2. Upload volume-ууд (tar.gz) ----------------------------------------
log "Volume backup: $UPLOADS_VOLUME..."
docker run --rm -v "$UPLOADS_VOLUME:/data:ro" -v "$BACKUP_DIR:/backup" alpine \
  tar czf "/backup/uploads_$STAMP.tar.gz" -C /data . || fail "tar амжилтгүй: $UPLOADS_VOLUME"
log "Volume backup OK → uploads_$STAMP.tar.gz"

log "Volume backup: $PUBLIC_VOLUME..."
docker run --rm -v "$PUBLIC_VOLUME:/data:ro" -v "$BACKUP_DIR:/backup" alpine \
  tar czf "/backup/public_uploads_$STAMP.tar.gz" -C /data . || fail "tar амжилтгүй: $PUBLIC_VOLUME"
log "Volume backup OK → public_uploads_$STAMP.tar.gz"

# --- 3. Хуучныг цэвэрлэх (retention) --------------------------------------
find "$BACKUP_DIR" -type f \
  \( -name 'taskflow_*.dump' -o -name 'uploads_*.tar.gz' -o -name 'public_uploads_*.tar.gz' \) \
  -mtime "+$RETENTION_DAYS" -print -delete | while read -r f; do
    log "Хуучин backup устгав: $(basename "$f")"
  done

log "БҮГД АМЖИЛТТАЙ (retention $RETENTION_DAYS хоног)."
