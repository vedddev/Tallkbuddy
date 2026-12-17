#!/usr/bin/env bash
# Run from the repository root on the staging host under a restricted account.
set -euo pipefail
set -C
umask 077

if [[ -z "${TALKBUDDY_BACKUP_DIR:-}" ]]; then
  echo "Set TALKBUDDY_BACKUP_DIR to a private backup directory" >&2
  exit 2
fi
if [[ ! -d "$TALKBUDDY_BACKUP_DIR" ]]; then
  echo "Backup directory does not exist" >&2
  exit 2
fi
if [[ ! -f backend/.env.compose ]]; then
  echo "Private backend/.env.compose file is missing" >&2
  exit 2
fi

stamp="$(date -u +%Y%m%dT%H%M%SZ)"
destination="$TALKBUDDY_BACKUP_DIR/talkbuddy-staging-$stamp.dump"
temporary="${destination}.partial"
trap 'rm -f -- "$temporary"' EXIT

docker compose --env-file backend/.env.compose -f compose.production.yml exec -T db sh -c \
  'exec pg_dump -U "$POSTGRES_USER" -Fc "$POSTGRES_DB"' > "$temporary"
test -s "$temporary"
mv -- "$temporary" "$destination"
sha256sum -- "$destination" > "${destination}.sha256"
trap - EXIT
echo "Staging backup created: $destination"
