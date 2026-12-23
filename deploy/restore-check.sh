#!/usr/bin/env bash
# Proves the newest backup can be restored. It restores the dump into a
# throwaway PostgreSQL container (no published port), counts the rows of the
# main tables, and compares them with the live database. The container is
# always removed. Exit 0 when every count matches.
#
# Usage: deploy/restore-check.sh [dump]   (default: newest file in ./backups)
#
# Run it right after a backup: rows written in between make counts differ.
# Without an argument it also fails when the newest dump is older than
# MAX_AGE_HOURS: that means the nightly backup has stopped.
set -euo pipefail

APP_DIR="${APP_DIR:-/srv/own-space}"
POSTGRES_IMAGE="${POSTGRES_IMAGE:-postgres:19-alpine}"
TABLES=(User Title Chapter Page Video Category)
COMPOSE_FILE_NAME="${COMPOSE_FILE_NAME:-docker-compose.prod.yml}"
MAX_AGE_HOURS="${MAX_AGE_HOURS:-26}"
COMPOSE=(docker compose -f "$APP_DIR/$COMPOSE_FILE_NAME" --env-file "$APP_DIR/.env")

cd "$APP_DIR"
dump="${1:-$(ls -1t backups/*.dump | head -n 1)}"
[ -f "$dump" ] || { echo "No dump found" >&2; exit 1; }
if [ -z "${1:-}" ] && [ -n "$(find "$dump" -mmin +$((MAX_AGE_HOURS * 60)))" ]; then
  echo "Newest dump $dump is older than $MAX_AGE_HOURS hours: backups have stopped. See backups/backup.log." >&2
  exit 1
fi

name="restore-check-$$"
cleanup() { docker rm -f "$name" > /dev/null 2>&1 || true; }
trap cleanup EXIT

docker run -d --name "$name" -e POSTGRES_PASSWORD=restore-check \
  -e POSTGRES_DB=restore "$POSTGRES_IMAGE" > /dev/null
until docker exec "$name" pg_isready -U postgres -d restore > /dev/null 2>&1; do sleep 1; done

docker exec -i "$name" pg_restore --no-owner --no-acl -U postgres -d restore < "$dump"

count_sql() {
  local sql=""
  for table in "${TABLES[@]}"; do
    sql+="SELECT '$table', count(*) FROM \"$table\" UNION ALL "
  done
  echo "${sql% UNION ALL };"
}

restored="$(docker exec "$name" psql -U postgres -d restore -At -F ' ' -c "$(count_sql)")"
live="$("${COMPOSE[@]}" exec -T db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -At -F " " -c "$0"' "$(count_sql)")"

echo "dump: $dump"
printf '%-10s %10s %10s\n' table live restored
status=0
for table in "${TABLES[@]}"; do
  l="$(awk -v t="$table" '$1 == t { print $2 }' <<< "$live")"
  r="$(awk -v t="$table" '$1 == t { print $2 }' <<< "$restored")"
  mark=""
  [ "$l" = "$r" ] || { mark="  DIFFERENT"; status=1; }
  printf '%-10s %10s %10s%s\n' "$table" "$l" "$r" "$mark"
done
[ "$status" -eq 0 ] && echo "Restore check passed" || echo "Restore check FAILED"
exit "$status"
