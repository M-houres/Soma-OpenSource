#!/bin/sh
set -eu

VOLUME="${SOMA_BACKUP_VOLUME:-soma_ops_backups}"
STAGE="${SOMA_BACKUP_OFFSITE_STAGE:-/var/lib/soma-backup-offsite-staging}"
SSH_KEY="${SOMA_BACKUP_OFFSITE_SSH_KEY:-/etc/soma/soma-offsite_ed25519}"
KNOWN_HOSTS="${SOMA_BACKUP_OFFSITE_KNOWN_HOSTS:-/etc/soma/soma-offsite_known_hosts}"
TARGET="${SOMA_BACKUP_OFFSITE_TARGET-}"
IMAGE="${SOMA_BACKUP_OFFSITE_IMAGE:-postgres:16-alpine}"
RCLONE="${SOMA_BACKUP_RCLONE:-/usr/local/bin/rclone}"
RCLONE_CONFIG="${SOMA_BACKUP_RCLONE_CONFIG:-/etc/soma/rclone-cos.conf}"
COS_REMOTE="${SOMA_BACKUP_COS_REMOTE:-cos}"
COS_BUCKET="${SOMA_BACKUP_COS_BUCKET:-soma-backup-restin-20261110-1259596337}"
COS_PREFIX="${SOMA_BACKUP_COS_PREFIX:-soma-ops}"

install -d -m 700 "$STAGE"
find "$STAGE" -mindepth 1 -maxdepth 1 -type f -delete

docker run --rm \
  -v "${VOLUME}:/backup:ro" \
  -v "${STAGE}:/out" \
  "$IMAGE" sh -c 'cp /backup/*.soma-pgbackup /backup/*.manifest.json /backup/*.sha256 /out/'

chmod 600 "$STAGE"/*

status=0

if [ -n "$COS_BUCKET" ]; then
  if ! "$RCLONE" --config "$RCLONE_CONFIG" copy --checksum --transfers 4 --checkers 8 \
    "${STAGE}/" "${COS_REMOTE}:${COS_BUCKET}/${COS_PREFIX}/"; then
    echo "soma-backup-offsite: COS copy failed" >&2
    status=1
  elif ! "$RCLONE" --config "$RCLONE_CONFIG" check --checksum --one-way \
    "$STAGE" "${COS_REMOTE}:${COS_BUCKET}/${COS_PREFIX}/"; then
    echo "soma-backup-offsite: COS verification failed" >&2
    status=1
  fi
else
  echo "soma-backup-offsite: COS target disabled" >&2
  status=1
fi

if [ -n "$TARGET" ]; then
  if ! rsync -a --ignore-existing --chmod=D700,F600 --omit-dir-times \
    -e "ssh -i ${SSH_KEY} -o BatchMode=yes -o IdentitiesOnly=yes -o StrictHostKeyChecking=yes -o UserKnownHostsFile=${KNOWN_HOSTS}" \
    "${STAGE}/" "$TARGET"; then
    echo "soma-backup-offsite: Singapore rsync failed" >&2
    status=1
  fi
else
  echo "soma-backup-offsite: Singapore target disabled (optional; COS remains mandatory)" >&2
fi

exit "$status"
