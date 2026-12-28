#!/usr/bin/env bash
# What GitHub starts on the VPS after a merge into main. The deploy key is
# tied to this script in /root/.ssh/authorized_keys, so it can do nothing else:
#   restrict,command="/srv/own-space/deploy/remote-update.sh" ssh-ed25519 …
#
# SSH passes what the caller typed in SSH_ORIGINAL_COMMAND. Only a full commit
# hash is accepted, and update.sh checks that it is on main.
#
# The Actions log is public, so the output of the update stays in a file in
# LOG_DIR and the caller gets one line. See docs/deploy.md.
set -euo pipefail

APP_DIR="${APP_DIR:-/srv/own-space}"
LOG_DIR="${LOG_DIR:-/var/log/own-space}"
KEEP_LOGS="${KEEP_LOGS:-20}"

# A function, so bash reads the whole script before the update replaces it.
main() {
  local commit="${SSH_ORIGINAL_COMMAND:-}" log result old
  if [[ ! "$commit" =~ ^[0-9a-f]{40}$ ]]; then
    echo "REFUSED: send one full commit hash" >&2
    exit 1
  fi

  # The log can hold private data: only the owner of the server may read it.
  umask 077
  mkdir -p "$LOG_DIR"
  log="$LOG_DIR/$(date -u +%Y-%m-%dT%H%M%S)-${commit:0:7}.log"

  # The update must not make its own files private, so it gets the usual umask.
  if ! (umask 022 && "$APP_DIR/deploy/update.sh" --commit "$commit") > "$log" 2>&1 < /dev/null; then
    echo "FAILED: ${commit:0:7} was not deployed. On the VPS, read $log" >&2
    exit 1
  fi

  result="$(sed -n 's/^RESULT: \([a-z]*\)$/\1/p' "$log" | tail -n 1)"
  echo "OK: ${commit:0:7} ${result:-finished}"

  # The names start with the time, so the sorted list is oldest first.
  for old in $(ls "$LOG_DIR" | grep '\.log$' | sort -r | tail -n "+$((KEEP_LOGS + 1))"); do
    rm -f -- "$LOG_DIR/$old"
  done
}

main "$@"
exit
