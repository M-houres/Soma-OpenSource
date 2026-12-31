#!/usr/bin/env bash
set -Eeuo pipefail

backup_argument="${1:?usage: rollback-soma-website-incremental.sh <incremental-backup-directory>}"
site_root="${SOMA_SITE_ROOT:-/var/www/soma}"
backup_root="${SOMA_BACKUP_ROOT:-/var/www/soma-incremental-backups}"
allow_nonproduction="${SOMA_ALLOW_NONPROD_ROLLBACK:-0}"
production_site="/var/www/soma"

test -d "$site_root"
test -d "$backup_root"
test -d "$backup_argument"
test ! -L "$site_root"
test ! -L "$backup_argument"

resolved_site="$(realpath -e -- "$site_root")"
resolved_backup="$(realpath -e -- "$backup_argument")"
resolved_backup_root="$(realpath -e -- "$backup_root")"

is_production=0
if [[ "$resolved_site" == "$production_site" ]]; then
  is_production=1
fi
if [[ "$is_production" -eq 0 && "$allow_nonproduction" != "1" ]]; then
  echo "non-production site rollback requires SOMA_ALLOW_NONPROD_ROLLBACK=1" >&2
  exit 2
fi
if [[ "$is_production" -eq 1 ]]; then
  test "$(id -u)" -eq 0
  command -v nginx >/dev/null
  command -v systemctl >/dev/null
fi

case "$resolved_backup" in
  "$resolved_backup_root"/*) ;;
  *)
    echo "backup must be a direct child of $resolved_backup_root" >&2
    exit 2
    ;;
esac

test -f "$resolved_backup/.new-files.txt"
test -s "$resolved_backup/SHA256SUMS.txt"
test -s "$resolved_backup/SHA256SUMS.txt.gz"
if find "$resolved_backup" -mindepth 1 -maxdepth 1 \( -type d -o -type l \) -print -quit | grep -q .; then
  echo "backup contains unsupported directories or symbolic links" >&2
  exit 1
fi

validate_name() {
  local name="$1"
  if [[ -z "$name" || "$name" == */* || "$name" == "." || "$name" == ".." ]]; then
    return 1
  fi
  case "$name" in
    SHA256SUMS.txt|SHA256SUMS.txt.gz|sitemap.xml|sitemap.xml.gz|tutorials.html|tutorials.html.gz)
      return 0
      ;;
    case-*.html|case-*.html.gz|skill-*.html|skill-*.html.gz|tutorial-*.html|tutorial-*.html.gz)
      return 0
      ;;
  esac
  return 1
}

mapfile -t backup_files < <(
  find "$resolved_backup" -mindepth 1 -maxdepth 1 -type f ! -name '.new-files.txt' -printf '%f\n' | sort
)
if [[ "${#backup_files[@]}" -eq 0 ]]; then
  echo "backup has no restorable files" >&2
  exit 1
fi
for name in "${backup_files[@]}"; do
  if ! validate_name "$name"; then
    echo "backup contains an unsupported file: $name" >&2
    exit 1
  fi
done

mapfile -t new_files < <(sed -e 's/\r$//' "$resolved_backup/.new-files.txt" | sed '/^$/d')
for name in "${new_files[@]}"; do
  if ! validate_name "$name"; then
    echo "new-file manifest contains an unsupported path: $name" >&2
    exit 1
  fi
done

mapfile -t affected_files < <(
  {
    printf '%s\n' "${backup_files[@]}"
    printf '%s\n' "${new_files[@]}"
  } | sed '/^$/d' | sort -u
)

stamp="$(date -u +%Y%m%dT%H%M%SZ)"
undo="$(mktemp -d "$resolved_backup_root/rollback-undo-$stamp.XXXXXX")"
: > "$undo/.new-files.txt"
undo_files=()
for name in "${affected_files[@]}"; do
  if [[ -e "$resolved_site/$name" ]]; then
    install -D -m 0644 -- "$resolved_site/$name" "$undo/$name"
    undo_files+=("$name")
  else
    printf '%s\n' "$name" >> "$undo/.new-files.txt"
  fi
done

reload_nginx() {
  if [[ "$is_production" -eq 1 ]]; then
    nginx -t
    systemctl reload nginx
  fi
}

restore_undo() {
  while IFS= read -r name; do
    if [[ -n "$name" ]]; then
      rm -f -- "$resolved_site/$name"
    fi
  done < "$undo/.new-files.txt"
  for name in "${undo_files[@]}"; do
    install -D -m 0644 -- "$undo/$name" "$resolved_site/$name"
  done
}

on_error() {
  local status=$?
  trap - ERR
  set +e
  restore_undo
  reload_nginx
  echo "rollback failed; restored the pre-rollback website state from $undo" >&2
  exit "$status"
}
trap on_error ERR

for name in "${new_files[@]}"; do
  rm -f -- "$resolved_site/$name"
  if [[ "$name" != *.gz ]]; then
    rm -f -- "$resolved_site/$name.gz"
  fi
done
for name in "${backup_files[@]}"; do
  install -D -m 0644 -- "$resolved_backup/$name" "$resolved_site/$name"
done

(
  cd "$resolved_site"
  sha256sum -c SHA256SUMS.txt --quiet
)
find "$resolved_site" -type f -name '*.gz' -print0 | xargs -0 -r -n1 gzip -t
reload_nginx
trap - ERR

echo "rolled_back_at=$stamp"
echo "backup=$resolved_backup"
echo "undo=$undo"
echo "restored_files=${#backup_files[@]}"
echo "removed_new_files=${#new_files[@]}"
