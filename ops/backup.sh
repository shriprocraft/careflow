#!/bin/sh
set -eu
umask 077
: "${PGDATABASE:?Set the source PGDATABASE name}"
: "${BACKUP_DIR:?Set BACKUP_DIR to a private encrypted backup mount}"
mkdir -p "$BACKUP_DIR"
name="careflow-$(date -u +%Y%m%dT%H%M%SZ).dump"
temp="$(mktemp "$BACKUP_DIR/.careflow.XXXXXX")"
trap 'rm -f "$temp"' EXIT
pg_dump --format=custom --no-owner --no-privileges --exclude-table-data='public."Session"' --exclude-table-data='public."LoginLimit"' --file="$temp"
pg_restore --list "$temp" >/dev/null
test ! -e "$BACKUP_DIR/$name"
mv "$temp" "$BACKUP_DIR/$name"
printf '%s\n' "$BACKUP_DIR/$name"
