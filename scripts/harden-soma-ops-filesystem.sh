#!/usr/bin/env bash
set -Eeuo pipefail
umask 027

export PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin

readonly BACKUP_ROOT=/var/lib/soma-filesystem-hardening
readonly TARGETS=(/opt/soma-ops /opt/soma-ops-backup)

usage() {
  cat <<'EOF'
Usage: harden-soma-ops-filesystem.sh <apply|verify|restore <backup-dir>>

apply   Record and remove group/world write access from the root-owned Soma Ops
        deployment trees. Secrets and database dumps become mode 0600; ordinary
        source/config files become 0640; directories become 0750.
verify  Prove both trees are root-owned and contain no group/world-writable entry.
restore <backup-dir>
        Restore the exact modes recorded by an earlier apply.
EOF
}

die() {
  printf 'harden-soma-ops-filesystem: %s\n' "$*" >&2
  exit 1
}

require_root() {
  [[ ${EUID:-$(id -u)} -eq 0 ]] || die 'run this script as root'
}

validate_tree() {
  local path="$1" unexpected
  [[ -d "$path" && ! -L "$path" ]] || die "target must be a real directory: $path"
  [[ "$(stat -c '%u:%g' -- "$path")" == '0:0' ]] || die "target must be root:root: $path"
  unexpected="$(find "$path" -xdev \( ! -user root -o ! -group root \) -print -quit)"
  [[ -z "$unexpected" ]] || die "tree contains a non-root-owned entry: $unexpected"
}

record_modes() {
  local output="$1"
  : > "$output"
  local path
  for path in "${TARGETS[@]}"; do
    find "$path" -xdev -printf '%m %u:%g %p\n' | sort >> "$output"
  done
}

hardened_mode_for_file() {
  local path="$1" name
  name="$(basename -- "$path")"
  case "$name" in
    .env | .env.* | *.dump | *.soma-pgbackup | *.sha256 | *.manifest.json | *.pem | *.key)
      printf '0600\n'
      ;;
    *)
      printf '0640\n'
      ;;
  esac
}

apply_hardening() {
  require_root
  local path backup_dir modes_before stamp
  for path in "${TARGETS[@]}"; do
    validate_tree "$path"
  done

  install -d -m 0700 -o root -g root "$BACKUP_ROOT"
  stamp="$(date -u +%Y%m%dT%H%M%SZ)"
  backup_dir="${BACKUP_ROOT}/${stamp}"
  install -d -m 0700 -o root -g root "$backup_dir"
  modes_before="$backup_dir/modes.before"
  record_modes "$modes_before"
  chmod 0600 "$modes_before"

  for path in "${TARGETS[@]}"; do
    find "$path" -xdev -type d -exec chmod 0750 {} +
    while IFS= read -r -d '' entry; do
      chmod "$(hardened_mode_for_file "$entry")" -- "$entry"
    done < <(find "$path" -xdev -type f -print0)
  done

  if ! (verify_trees); then
    restore_modes "$backup_dir"
    die 'post-change verification failed; original modes restored'
  fi
  if ! docker compose -f /opt/soma-ops/docker-compose.yml config --quiet; then
    restore_modes "$backup_dir"
    die 'Soma Ops compose validation failed; original modes restored'
  fi
  if ! SOMA_BACKUP_ENV_FILE=/etc/soma/soma-backup.env \
    SOMA_BACKUP_PASSPHRASE_FILE=/etc/soma/soma-backup-passphrase \
    SOMA_OPS_NETWORK=soma-ops_default \
    docker compose -f /opt/soma-ops-backup/deploy/docker-compose.backup.yml config --quiet; then
    restore_modes "$backup_dir"
    die 'backup compose validation failed; original modes restored'
  fi

  printf 'filesystem=hardened\n'
  printf 'backup=%s\n' "$backup_dir"
  printf 'modes_before_sha256=%s\n' "$(sha256sum -- "$modes_before" | awk '{print $1}')"
}

verify_trees() {
  local path writable
  for path in "${TARGETS[@]}"; do
    validate_tree "$path"
    writable="$(find "$path" -xdev -perm /022 -print -quit)"
    [[ -z "$writable" ]] || die "group/world-writable entry remains: $writable"
  done
  printf 'filesystem=verified\n'
}

restore_modes() {
  local backup_dir="${1:-}" modes_before mode owner path
  [[ -n "$backup_dir" && -d "$backup_dir" && ! -L "$backup_dir" ]] \
    || die 'restore requires a real backup directory'
  require_root
  modes_before="$backup_dir/modes.before"
  [[ -s "$modes_before" ]] || die 'modes.before is missing or empty'
  while IFS=' ' read -r mode owner path; do
    [[ -n "$mode" && -n "$owner" && -n "$path" ]] || die 'invalid modes.before entry'
    case "$path" in
      /opt/soma-ops/* | /opt/soma-ops-backup/* | /opt/soma-ops | /opt/soma-ops-backup) ;;
      *) die "refusing to restore an unexpected path: $path" ;;
    esac
    chmod "$mode" -- "$path"
  done < "$modes_before"
  printf 'filesystem=restored\n'
  printf 'backup=%s\n' "$backup_dir"
}

main() {
  [[ $# -gt 0 ]] || {
    usage
    exit 2
  }
  case "$1" in
    apply) apply_hardening ;;
    verify) require_root; verify_trees ;;
    restore)
      [[ $# -eq 2 ]] || die 'restore requires exactly one backup directory'
      restore_modes "$2"
      ;;
    help | --help | -h) usage ;;
    *) usage >&2; exit 2 ;;
  esac
}

main "$@"
