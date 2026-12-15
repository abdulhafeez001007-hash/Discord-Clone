#!/usr/bin/env bash
set -euo pipefail

# Daily PostgreSQL backup script for Supabase -> GoDaddy VPS local/offsite storage
# Usage: DATABASE_URL="..." ./deploy/scripts/backup-db.sh

BACKUP_DIR="${BACKUP_DIR:-/var/backups/aether}"
RETENTION_DAYS="${RETENTION_DAYS:-14}"
TIMESTAMP="$(date +%Y%m%d_%H%M%S)"
BACKUP_FILE="${BACKUP_DIR}/aether_${TIMESTAMP}.sql.gz"

if [[ -z "${DATABASE_URL:-}" ]]; then
  echo "ERROR: DATABASE_URL environment variable is required" >&2
  exit 1
fi

mkdir -p "${BACKUP_DIR}"
pg_dump "${DATABASE_URL}" --no-owner --no-privileges | gzip > "${BACKUP_FILE}"

# Prune backups older than retention window
find "${BACKUP_DIR}" -type f -name "aether_*.sql.gz" -mtime +"${RETENTION_DAYS}" -delete

echo "[backup-db] Created ${BACKUP_FILE}"
