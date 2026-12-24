#!/usr/bin/env bash
# Updates the live site to the newest commit on main. Run on the VPS host:
#   deploy/update.sh             # only when something changed
#   deploy/update.sh --rebuild   # build again, e.g. after changing APP_ORIGIN in .env
#
# 1. Pulls main. Stops if the server has local changes or another branch.
# 2. Backs up the database first when the update has new migrations.
# 3. Builds the new images while the old site keeps running.
# 4. Migrates, switches to the new images and waits until they are healthy.
#
# .env gets the new APP_IMAGE_TAG only after the build and the migrations
# succeed, so a failure before the switch leaves the old site running. See
# docs/deploy.md.
set -euo pipefail

APP_DIR="${APP_DIR:-/srv/own-space}"
BRANCH="${BRANCH:-main}"
COMPOSE_FILE_NAME="${COMPOSE_FILE_NAME:-docker-compose.prod.yml}"
HEALTH_TIMEOUT_SECONDS="${HEALTH_TIMEOUT_SECONDS:-120}"
COMPOSE=(docker compose -f "$APP_DIR/$COMPOSE_FILE_NAME" --env-file "$APP_DIR/.env")

say() { printf '\n== %s\n' "$*"; }
stop() { printf 'STOP: %s\n' "$*" >&2; exit 1; }
env_value() { sed -n "s/^$1=//p" .env | tail -n 1; }

# True when the given paths differ between the live commit and the new one. A
# live tag that is not a known commit counts as "everything changed".
changed() {
  git rev-parse --verify --quiet "$live^{commit}" > /dev/null || return 0
  ! git diff --quiet "$live" HEAD -- "$@"
}

# A function, so bash reads the whole script before `git pull` replaces it.
main() {
  local rebuild=0 live new domain
  case "${1:-}" in
    "") ;;
    --rebuild) rebuild=1 ;;
    *) stop "unknown option $1 (use --rebuild or nothing)" ;;
  esac

  cd "$APP_DIR"
  [ -f .env ] || stop "$APP_DIR/.env does not exist"
  [ "$(git rev-parse --abbrev-ref HEAD)" = "$BRANCH" ] || stop "the server is not on branch $BRANCH"
  [ -z "$(git status --porcelain --untracked-files=no)" ] || stop "files were changed on the server, see: git status"

  say "Getting the newest $BRANCH"
  git pull --ff-only origin "$BRANCH"
  live="$(env_value APP_IMAGE_TAG)"
  new="$(git rev-parse --short HEAD)"
  domain="$(env_value DOMAIN)"
  [ -n "$domain" ] || stop "DOMAIN is empty in .env"
  grep -q '^APP_IMAGE_TAG=' .env || stop "APP_IMAGE_TAG is missing in .env"
  echo "live: ${live:-none}, newest: $new"

  # Documents and the scripts in deploy/ are not part of the running site.
  if [ "$rebuild" -eq 1 ] || changed . ':(exclude)*.md' ':(exclude)deploy'; then
    if changed prisma/migrations; then
      say "New migrations: backing up the database first"
      deploy/backup.sh
    fi

    # The shell's value wins over .env, which still names the live images.
    export APP_IMAGE_TAG="$new"
    say "Building $new (the old site keeps running)"
    "${COMPOSE[@]}" build app tools
    say "Migrating the database"
    "${COMPOSE[@]}" run --rm tools pnpm exec prisma migrate deploy

    say "Switching to $new"
    sed -i "s/^APP_IMAGE_TAG=.*/APP_IMAGE_TAG=$new/" .env
    if ! "${COMPOSE[@]}" up -d --wait --wait-timeout "$HEALTH_TIMEOUT_SECONDS"; then
      "${COMPOSE[@]}" logs --tail 30 app || true
      echo "To go back: set APP_IMAGE_TAG=$live in .env, then: docker compose -f $COMPOSE_FILE_NAME up -d app" >&2
      stop "$new did not become healthy"
    fi
  elif ! changed deploy/Caddyfile; then
    say "Nothing to update: the site already runs the newest code"
    return
  fi

  # Caddy keeps the old file until its container is made again.
  if changed deploy/Caddyfile; then
    say "Caddyfile changed: restarting Caddy"
    "${COMPOSE[@]}" up -d --no-deps --force-recreate caddy
  fi

  say "Checking https://$domain/health"
  curl -fsS --retry 5 --retry-delay 3 --retry-all-errors -m 10 "https://$domain/health" \
    || stop "the site does not answer, see: docker compose -f $COMPOSE_FILE_NAME logs --tail 50 app caddy"
  say "Done: the site runs $(env_value APP_IMAGE_TAG)"
}

main "$@"
exit
