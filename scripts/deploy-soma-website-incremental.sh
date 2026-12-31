#!/usr/bin/env bash
set -Eeuo pipefail
umask 027

export PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
readonly SAFE_EXTRACTOR=/root/safe-extract-site-archive.py

archive="${1:?usage: deploy-soma-website-incremental.sh <archive> <expected-changed-html> }"
expected_changes="${2:?usage: deploy-soma-website-incremental.sh <archive> <expected-changed-html> }"
site_root="/var/www/soma"
backup_root="/var/www/soma-incremental-backups"
stamp="$(date -u +%Y%m%dT%H%M%SZ)"
stage="$(mktemp -d /var/www/.soma-stage.XXXXXX)"
backup="$backup_root/$stamp"

test "$site_root" = "/var/www/soma"
test -s "$archive"
case "$expected_changes" in
  ''|*[!0-9]*) echo "expected-changed-html must be an integer" >&2; exit 2 ;;
esac

test "$(id -u)" -eq 0
test -f "$SAFE_EXTRACTOR"
test ! -L "$SAFE_EXTRACTOR"
test "$(stat -c '%u' -- "$SAFE_EXTRACTOR")" = "0"
test "$(( 8#$(stat -c '%a' -- "$SAFE_EXTRACTOR") & 8#022 ))" -eq 0
command -v python3 >/dev/null

cleanup_stage() {
  if [[ -d "$stage" ]]; then rm -rf -- "$stage"; fi
}
trap cleanup_stage EXIT

python3 "$SAFE_EXTRACTOR" "$archive" "$stage"
chmod -R u=rwX,go=rX "$stage"
test -f "$stage/index.html"
test -f "$stage/cases.html"
test -s "$stage/SHA256SUMS.txt"
(
  cd "$stage"
  sha256sum -c SHA256SUMS.txt --quiet
)

for forbidden in downloads scripts data README.md; do
  if [[ -e "$stage/$forbidden" ]]; then
    echo "archive contains excluded path: $forbidden" >&2
    exit 1
  fi
done

mapfile -t changed < <(
  cd "$stage"
  find . -type f ! -name SHA256SUMS.txt -print0 |
    while IFS= read -r -d '' file; do
      if [[ ! -e "$site_root/$file" ]] || ! cmp -s -- "$file" "$site_root/$file"; then
        printf '%s\n' "${file#./}"
      fi
    done | sort
)

if [[ "${#changed[@]}" != "$expected_changes" ]]; then
  echo "archive changes ${#changed[@]} files, expected $expected_changes" >&2
  printf '%s\n' "${changed[@]}" >&2
  exit 1
fi
if [[ "$expected_changes" -gt 0 ]]; then
  for file in "${changed[@]}"; do
    if [[ ! "$file" =~ ^((case|skill|tutorial)-[^/]+\.html|tutorials\.html|sitemap\.xml)$ ]]; then
      echo "unexpected incremental file: $file" >&2
      exit 1
    fi
  done
fi

mkdir -p "$backup"
new_files_manifest="$backup/.new-files.txt"
: > "$new_files_manifest"

backup_public_file() {
  local file="$1"
  if [[ -e "$site_root/$file" ]]; then
    install -D -m 0644 -- "$site_root/$file" "$backup/$file"
  else
    printf '%s\n' "$file" >> "$new_files_manifest"
  fi
}

for file in "${changed[@]}"; do
  backup_public_file "$file"
  backup_public_file "$file.gz"
  gzip -9 -n -k -f -- "$stage/$file"
done
backup_public_file "SHA256SUMS.txt"
backup_public_file "SHA256SUMS.txt.gz"

restore_previous() {
  while IFS= read -r file; do
    if [[ -n "$file" ]]; then rm -f -- "$site_root/$file"; fi
  done < "$new_files_manifest"
  for file in "${changed[@]}"; do
    if [[ -e "$backup/$file" ]]; then install -D -m 0644 -- "$backup/$file" "$site_root/$file"; fi
    if [[ -e "$backup/$file.gz" ]]; then install -D -m 0644 -- "$backup/$file.gz" "$site_root/$file.gz"; fi
  done
  install -D -m 0644 -- "$backup/SHA256SUMS.txt" "$site_root/SHA256SUMS.txt"
  install -D -m 0644 -- "$backup/SHA256SUMS.txt.gz" "$site_root/SHA256SUMS.txt.gz"
  nginx -t >/dev/null 2>&1 && systemctl reload nginx || true
}
trap restore_previous ERR

for file in "${changed[@]}"; do
  install -D -m 0644 -- "$stage/$file" "$site_root/$file"
  install -D -m 0644 -- "$stage/$file.gz" "$site_root/$file.gz"
done
install -D -m 0644 -- "$stage/SHA256SUMS.txt" "$site_root/SHA256SUMS.txt"
gzip -9 -n -k -f -- "$site_root/SHA256SUMS.txt"

(
  cd "$site_root"
  sha256sum -c SHA256SUMS.txt --quiet
)
find "$site_root" -type f -name '*.gz' -print0 | xargs -0 -r -n1 gzip -t
nginx -t
systemctl reload nginx
trap - ERR

echo "deployed_at=$stamp"
echo "backup=$backup"
echo "changed_html=${#changed[@]}"
echo "published_case_pages=$(find "$site_root" -maxdepth 1 -type f -name 'case-*.html' | wc -l | tr -d '[:space:]')"
echo "checksum_entries=$(wc -l < "$site_root/SHA256SUMS.txt" | tr -d '[:space:]')"
