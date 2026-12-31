#!/bin/sh
set -eu

DIRECTORY="${SOMA_OFFSITE_BACKUP_DIR:-/var/backups/soma-offsite}"
KEEP="${SOMA_OFFSITE_BACKUP_KEEP:-30}"

case "$KEEP" in
  ''|*[!0-9]*)
    echo "SOMA_OFFSITE_BACKUP_KEEP must be an integer." >&2
    exit 2
    ;;
esac
if [ "$KEEP" -lt 7 ]; then
  echo "SOMA_OFFSITE_BACKUP_KEEP must be at least 7." >&2
  exit 2
fi

install -d -m 700 "$DIRECTORY"
list="$(mktemp)"
trap 'rm -f "$list"' EXIT HUP INT TERM

find "$DIRECTORY" -mindepth 1 -maxdepth 1 -type f -name 'soma_ops-*.soma-pgbackup' \
  -printf '%T@ %p\n' | sort -rn > "$list"

tail -n +"$((KEEP + 1))" "$list" | while IFS=' ' read -r _ archive; do
  rm -f -- "$archive" "$archive.manifest.json" "$archive.sha256"
done
