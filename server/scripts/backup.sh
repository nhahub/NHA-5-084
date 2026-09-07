#!/usr/bin/env bash
# إنشاء نسخة احتياطية لقاعدة البيانات المستخدمة من الخادم (Linux — انظر backup.ps1 لويندوز)
# الاستخدام: bash backup.sh [مجلد النسخ] [اسم-القاعدة-البديل]
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BACKUP_ROOT="${1:-$SCRIPT_DIR/../backups}"
TARGET="${2:-pos_gold}"

ENV_FILE="$SCRIPT_DIR/../.env"
if [[ ! -f "$ENV_FILE" ]]; then
  echo "خطأ: $ENV_FILE غير موجود" >&2
  exit 1
fi

DATABASE_URL="$(grep -E '^DATABASE_URL=' "$ENV_FILE" | head -n1 | cut -d= -f2- | tr -d '"')"
if [[ -z "$DATABASE_URL" ]]; then
  echo "خطأ: لا يمكن قراءة DATABASE_URL من $ENV_FILE" >&2
  exit 1
fi

REST="${DATABASE_URL#mysql://}"
USER="${REST%%:*}"
REST="${REST#*:}"
PASS="${REST%%@*}"
HOSTPORT="${REST#*@}"
HOST="${HOSTPORT%%:*}"
PORT="${HOSTPORT#*:}"
PORT="${PORT%%/*}"
DB="${HOSTPORT#*/}"
DB="${DB%%\?*}"

if [[ "$TARGET" != "pos_gold" ]]; then DB="$TARGET"; fi

mkdir -p "$BACKUP_ROOT"
STAMP="$(date +%Y%m%d_%H%M%S)"
DUMP_FILE="$BACKUP_ROOT/${DB}_${STAMP}.sql"

MYSQL_PWD="$PASS" mysqldump \
  --single-transaction --routines --triggers \
  --set-gtid-purged=OFF --no-tablespaces \
  -h "$HOST" -P "$PORT" -u "$USER" "$DB" > "$DUMP_FILE"

SIZE_KB=$(( $(stat -c %s "$DUMP_FILE") / 1024 ))
echo "تم النسخ: $DUMP_FILE (${SIZE_KB} KB)"