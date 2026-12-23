#!/usr/bin/env bash
# Daily database backup on the VPS host. Cron runs it at 03:00 Vietnam time
# (20:00 UTC; see docs/deploy.md):
#   0 20 * * * /srv/own-space/deploy/backup.sh >> /srv/own-space/backups/backup.log 2>&1
#
# 1. Dumps the database with pg_dump (custom format) into ./backups.
# 2. Uploads the dump to the private B2 backup bucket (tools container).
# 3. Keeps the last KEEP_DAYS days of dumps on the VPS.
set -euo pipefail

APP_DIR="${APP_DIR:-/srv/own-space}"
KEEP_DAYS="${KEEP_DAYS:-7}"
COMPOSE_FILE_NAME="${COMPOSE_FILE_NAME:-docker-compose.prod.yml}"
COMPOSE=(docker compose -f "$APP_DIR/$COMPOSE_FILE_NAME" --env-file "$APP_DIR/.env")

cd "$APP_DIR"
mkdir -p backups
stamp="$(date -u +%Y-%m-%dT%H%M)"
dump="backups/$stamp.dump"

# The password stays inside the db container; pg_dump runs there.
"${COMPOSE[@]}" exec -T db sh -c 'pg_dump -Fc -U "$POSTGRES_USER" -d "$POSTGRES_DB"' > "$dump.partial"
mv "$dump.partial" "$dump"

"${COMPOSE[@]}" run --rm tools pnpm --silent backup:upload "/backups/$stamp.dump"

find backups -name '*.dump' -mtime +"$KEEP_DAYS" -delete

printf '{"time":"%s","level":"info","event":"backup.done","file":"%s","bytes":%s}\n' \
  "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$dump" "$(stat -c %s "$dump")"
