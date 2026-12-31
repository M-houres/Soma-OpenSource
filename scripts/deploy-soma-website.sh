#!/usr/bin/env bash
set -Eeuo pipefail
umask 027

export PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
readonly SAFE_EXTRACTOR=/root/safe-extract-site-archive.py

archive="${1:?usage: deploy-soma-website.sh <archive> <expected-published-cases>}"
expected_published="${2:?usage: deploy-soma-website.sh <archive> <expected-published-cases>}"
site_root="/var/www/soma"

test -s "$archive"
test "$site_root" = "/var/www/soma"
case "$expected_published" in
  ''|*[!0-9]*) echo "expected-published-cases must be an integer" >&2; exit 2 ;;
esac

test "$(id -u)" -eq 0
test -f "$SAFE_EXTRACTOR"
test ! -L "$SAFE_EXTRACTOR"
test "$(stat -c '%u' -- "$SAFE_EXTRACTOR")" = "0"
test "$(( 8#$(stat -c '%a' -- "$SAFE_EXTRACTOR") & 8#022 ))" -eq 0
command -v python3 >/dev/null

next="$(mktemp -d /var/www/.soma-next.XXXXXX)"
backup="/var/www/soma.backup-$(date -u +%Y%m%dT%H%M%SZ)"
cleanup_next() {
  if [[ -d "$next" ]]; then rm -rf -- "$next"; fi
}
trap cleanup_next EXIT

python3 "$SAFE_EXTRACTOR" "$archive" "$next"
chmod -R u=rwX,go=rX "$next"
test -f "$next/index.html"
if (( 10#$expected_published > 0 )); then
  test -f "$next/cases.html"
fi
test -s "$next/SHA256SUMS.txt"

# The checksum manifest belongs to the exact archive being deployed. Refuse a stale or partial
# bundle before it can replace the live tree; a later checksum update must never paper over a
# mismatched page.
(
  cd "$next"
  sha256sum -c SHA256SUMS.txt --quiet
)

for forbidden in downloads scripts data README.md; do
  if [[ -e "$next/$forbidden" ]]; then
    echo "archive contains excluded path: $forbidden" >&2
    exit 1
  fi
done

find "$next" -type f \( -name '*.html' -o -name '*.css' -o -name '*.js' -o -name '*.json' -o -name '*.svg' -o -name '*.xml' -o -name '*.txt' \) -print0 |
  while IFS= read -r -d '' file; do
    gzip -9 -n -k -f "$file"
  done
test -s "$next/index.html.gz"
published="$(find "$next" -maxdepth 1 -type f -name 'case-*.html' | wc -l | tr -d '[:space:]')"
if [[ "$published" != "$expected_published" ]]; then
  echo "published case page count $published does not match expected $expected_published" >&2
  exit 1
fi
if (( 10#$expected_published == 0 )); then
  for hidden in cases.html docs-cases.html tutorial-case-replay.html; do
    if [[ -e "$next/$hidden" ]]; then
      echo "archive contains hidden case route: $hidden" >&2
      exit 1
    fi
  done
fi

mv -- "$site_root" "$backup"
if ! mv -- "$next" "$site_root"; then
  mv -- "$backup" "$site_root"
  exit 1
fi

restore_previous() {
  rm -rf -- "$site_root"
  mv -- "$backup" "$site_root"
}
trap 'restore_previous' ERR

nginx -t
systemctl reload nginx
trap - ERR
trap - EXIT

echo "deployed_at=$(date -u +%Y-%m-%dT%H:%M:%SZ)"
echo "backup=$backup"
echo "published_case_pages=$published"
