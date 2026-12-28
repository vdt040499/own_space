#!/usr/bin/env bash
# Updates the live site to the newest commit on main. Run on the VPS host:
#   deploy/update.sh             # only when something changed
#   deploy/update.sh --rebuild   # build again, e.g. after changing APP_ORIGIN in .env
#   deploy/update.sh --commit <full hash>   # that commit of main, not the newest
#
# GitHub runs it with --commit after a merge, through deploy/remote-update.sh.
#
# 1. Pulls main. Stops if the server has local changes or another branch, or
#    if another update is running.
# 2. Backs up the database first when the update has new migrations.
# 3. Builds the new images while the old site keeps running.
# 4. Migrates, switches to the new images and waits until they are healthy.
# 5. Removes old images, except the newest KEEP_IMAGES and the live one.
#
# A success prints one line for remote-update.sh: "RESULT: deployed",
# "RESULT: unchanged" or "RESULT: skipped".
#
# .env gets the new APP_IMAGE_TAG only after the build and the migrations
# succeed, so a failure before the switch leaves the old site running. See
# docs/deploy.md.
set -euo pipefail

APP_DIR="${APP_DIR:-/srv/own-space}"
BRANCH="${BRANCH:-main}"
COMPOSE_FILE_NAME="${COMPOSE_FILE_NAME:-docker-compose.prod.yml}"
HEALTH_TIMEOUT_SECONDS="${HEALTH_TIMEOUT_SECONDS:-120}"
LOCK_WAIT_SECONDS="${LOCK_WAIT_SECONDS:-600}"
KEEP_IMAGES="${KEEP_IMAGES:-3}"
KEEP_BUILD_CACHE="${KEEP_BUILD_CACHE:-168h}"
IMAGES=(own-space-app own-space-tools)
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

# Keeps the newest images for a rollback. Build cache that was not used for a
# while goes too: it holds on to the disk space of the removed images.
remove_old_images() {
  local live image tag
  live="$(env_value APP_IMAGE_TAG)"
  for image in "${IMAGES[@]}"; do
    # The date comes first and sorts as text, so -r puts the newest on top.
    docker image ls "$image" --format '{{.CreatedAt}}|{{.Tag}}' | sort -r \
      | tail -n "+$((KEEP_IMAGES + 1))" | cut -d '|' -f 2 \
      | while read -r tag; do
        if [ "$tag" = "$live" ] || [ "$tag" = "<none>" ]; then continue; fi
        docker image rm "$image:$tag" < /dev/null || true
      done
  done
  docker builder prune -f --filter "until=$KEEP_BUILD_CACHE"
}

# A function, so bash reads the whole script before git replaces it.
main() {
  local rebuild=0 commit="" live new domain
  while [ "$#" -gt 0 ]; do
    case "$1" in
      --rebuild) rebuild=1 ;;
      --commit)
        commit="${2:-}"
        [[ "$commit" =~ ^[0-9a-f]{40}$ ]] || stop "--commit needs a full commit hash"
        shift
        ;;
      *) stop "unknown option $1 (use --rebuild, --commit <full hash> or nothing)" ;;
    esac
    shift
  done

  cd "$APP_DIR"
  [ -f .env ] || stop "$APP_DIR/.env does not exist"
  # Held until the script ends.
  exec 9> .git/own-space-update.lock
  flock -w "$LOCK_WAIT_SECONDS" 9 || stop "another update is running"
  [ "$(git rev-parse --abbrev-ref HEAD)" = "$BRANCH" ] || stop "the server is not on branch $BRANCH"
  [ -z "$(git status --porcelain --untracked-files=no)" ] || stop "files were changed on the server, see: git status"

  say "Getting ${commit:-the newest $BRANCH}"
  git fetch origin "$BRANCH"
  if [ -n "$commit" ]; then
    git merge-base --is-ancestor "$commit" "origin/$BRANCH" || stop "$commit is not on $BRANCH"
    # The same commit goes on: an earlier try may have failed after this point.
    if [ "$commit" != "$(git rev-parse HEAD)" ] && git merge-base --is-ancestor "$commit" HEAD; then
      say "Nothing to update: the server already has a newer commit"
      echo "RESULT: skipped"
      return
    fi
  fi
  git merge --ff-only "${commit:-origin/$BRANCH}"
  live="$(env_value APP_IMAGE_TAG)"
  new="$(git rev-parse --short HEAD)"
  domain="$(env_value DOMAIN)"
  [ -n "$domain" ] || stop "DOMAIN is empty in .env"
  grep -q '^APP_IMAGE_TAG=' .env || stop "APP_IMAGE_TAG is missing in .env"
  echo "live: ${live:-none}, newest: $new"

  # Documents, CI and the scripts in deploy/ are not part of the running site.
  if [ "$rebuild" -eq 1 ] || changed . ':(exclude)*.md' ':(exclude)deploy' ':(exclude).github'; then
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
    say "Nothing to update: the site already runs this code"
    echo "RESULT: unchanged"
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

  say "Removing old images"
  remove_old_images || echo "Old images were not all removed; the site is not affected" >&2

  say "Done: the site runs $(env_value APP_IMAGE_TAG)"
  echo "RESULT: deployed"
}

main "$@"
exit
