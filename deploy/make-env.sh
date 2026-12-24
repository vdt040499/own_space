#!/usr/bin/env bash
# Makes the production .env on the VPS. Asks for the domain and two emails,
# creates the database password and session secret, and copies the B2 and
# Bunny values from PROVIDERS. Never overwrites an existing .env and prints
# variable names only. See docs/deploy-notes.md.
#
# Usage: bash deploy/make-env.sh
set -euo pipefail
umask 077

PROVIDERS="${PROVIDERS:-/root/providers.env}"
PROVIDER_VALUES=10
DB_NAME="${DB_NAME:-ownspace}"

cd "$(dirname "$0")/.."
[ ! -e .env ] || { echo "STOP: .env already exists"; exit 1; }
found="$(grep -cE '^(B2|BUNNY)_[A-Z_]+=.+' "$PROVIDERS" || true)"
[ "$found" = "$PROVIDER_VALUES" ] || {
  echo "STOP: $PROVIDERS needs $PROVIDER_VALUES B2_ and BUNNY_ values, found ${found:-0}"
  exit 1
}

read -rp "Domain, without https://: " domain
read -rp "Email for Let's Encrypt (not shown on the site): " acme_email
read -rp "Contact email (shown on the terms page): " contact_email
db_password="$(openssl rand -hex 32)"

cat > .env <<EOF
DOMAIN=$domain
ACME_EMAIL=$acme_email
POSTGRES_USER=$DB_NAME
POSTGRES_PASSWORD=$db_password
POSTGRES_DB=$DB_NAME
DATABASE_URL=postgresql://$DB_NAME:$db_password@db:5432/$DB_NAME
SESSION_SECRET=$(openssl rand -base64 48)
APP_ORIGIN=https://$domain
CONTACT_EMAIL=$contact_email
STORAGE_DRIVER=b2
VIDEO_DRIVER=bunny
NEXT_PUBLIC_CDN_URL=https://img.$domain
VIDEO_RECHECK_SECONDS=
APP_IMAGE_TAG=$(git rev-parse --short HEAD)
EOF
grep -E '^(B2|BUNNY)_' "$PROVIDERS" >> .env
chmod 600 .env
echo "Made .env with:"
cut -d= -f1 .env
