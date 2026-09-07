#!/usr/bin/env bash
# استعادة نسخة احتياطية إلى قاعدة البيانات (Linux — انظر restore.ps1 لويندوز)
# الاستخدام: bash restore.sh <ملف النسخة> [Target] [--create-if-missing] [--drop-first]
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

DUMP="${1:-}"
if [[ -z "$DUMP" ]]; then
  echo "خطأ: استخدم: $0 <ملف النسخة> [Target] [--create-if-missing] [--drop-first]" >&2
  exit 1
fi

TARGET="pos_gold"
CREATE_IF_MISSING=0
DROP_FIRST=0
for arg in "${@:2}"; do
  case "$arg" in
    --create-if-missing) CREATE_IF_MISSING=1 ;;
    --drop-first) DROP_FIRST=1 ;;
    *) TARGET="$arg" ;;
  esac
done

if [[ ! -f "$DUMP" ]]; then
  echo "خطأ: ملف النسخة غير موجود: $DUMP" >&2
  exit 1
fi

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

MYSQL_PWD="$PASS" mysql --default-character-set=utf8mb4 -h "$HOST" -P "$PORT" -u "$USER" -e "SELECT 1 FROM DUAL" >/dev/null || {
  echo "خطأ: تعذر الاتصال بخادم MySQL" >&2
  exit 1
}

if [[ "$DROP_FIRST" == "1" ]]; then
  MYSQL_PWD="$PASS" mysql -h "$HOST" -P "$PORT" -u "$USER" -e "DROP DATABASE IF EXISTS \`$TARGET\`"
  CREATE_IF_MISSING=1
fi

EXISTS="$(MYSQL_PWD="$PASS" mysql -N -h "$HOST" -P "$PORT" -u "$USER" \
  -e "SELECT COUNT(*) FROM information_schema.SCHEMATA WHERE SCHEMA_NAME='$TARGET'")"

if [[ "$(echo "$EXISTS" | tr -d '[:space:]')" == "0" ]]; then
  if [[ "$CREATE_IF_MISSING" == "0" ]]; then
    echo "خطأ: قاعدة $TARGET غير موجودة — أعد التشغيل مع --create-if-missing" >&2
    exit 1
  fi
  MYSQL_PWD="$PASS" mysql -h "$HOST" -P "$PORT" -u "$USER" \
    -e "CREATE DATABASE \`$TARGET\` DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci"
fi

MYSQL_PWD="$PASS" mysql --default-character-set=utf8mb4 -h "$HOST" -P "$PORT" -u "$USER" "$TARGET" < "$DUMP"

TABLE_COUNT="$(MYSQL_PWD="$PASS" mysql -N -h "$HOST" -P "$PORT" -u "$USER" \
  -e "SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA='$TARGET'")"
echo "تمت الاستعادة إلى $TARGET ($(echo "$TABLE_COUNT" | tr -d '[:space:]') جدول)"