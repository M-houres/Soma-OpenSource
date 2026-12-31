#!/usr/bin/env bash
set -Eeuo pipefail

# Idempotently enables Nginx static gzip for the Soma website after proving that
# every .gz file is byte-equivalent to its source. Run as root on the origin host.

conf="${SOMA_NGINX_CONF:-/etc/nginx/conf.d/soma.conf}"
site_root="${SOMA_SITE_ROOT:-/var/www/soma}"
sample_domain="${SOMA_SAMPLE_DOMAIN:-soma.restin.top}"

test "$(id -u)" -eq 0
test -f "$conf"
test -d "$site_root"
command -v nginx >/dev/null
command -v systemctl >/dev/null
command -v curl >/dev/null

gzip_pairs=0
while IFS= read -r -d '' gz; do
  source_file="${gz%.gz}"
  if [[ ! -f "$source_file" ]]; then
    echo "missing gzip source: $source_file" >&2
    exit 1
  fi
  if ! zcat -- "$gz" | cmp -s - -- "$source_file"; then
    echo "gzip content mismatch: $gz" >&2
    exit 1
  fi
  gzip_pairs=$((gzip_pairs + 1))
done < <(find "$site_root" -type f -name '*.gz' -print0)
if [[ "$gzip_pairs" -eq 0 ]]; then
  echo "no precompressed files found under $site_root" >&2
  exit 1
fi

stamp="$(date -u +%Y%m%dT%H%M%SZ)"
backup="$conf.bak-gzip-static-$stamp"
cp -a -- "$conf" "$backup"

rollback() {
  cp -a -- "$backup" "$conf"
  nginx -t >/dev/null 2>&1 && systemctl reload nginx || true
}
trap rollback ERR

if ! grep -qE '^[[:space:]]*gzip_static[[:space:]]+on;' "$conf"; then
  if ! grep -qE '^[[:space:]]*gzip_types[[:space:]]' "$conf"; then
    echo "gzip_types directive not found in $conf" >&2
    exit 1
  fi
  pending="$(mktemp "$conf.gzip-static.XXXXXX")"
  awk '
    { print }
    /^[[:space:]]*gzip_types[[:space:]]/ && !inserted {
      print "    gzip_static on;";
      print "    gzip_vary on;";
      print "    gzip_proxied any;";
      inserted = 1;
    }
  ' "$conf" > "$pending"
  install -m 0644 -- "$pending" "$conf"
  rm -f -- "$pending"
fi

nginx -t
systemctl reload nginx

sample="$site_root/index.html"
sample_gz="$sample.gz"
if [[ -f "$sample" && -f "$sample_gz" ]]; then
  expected_bytes="$(stat -c %s -- "$sample_gz")"
  actual_bytes="$(curl -ksS --resolve "$sample_domain:443:127.0.0.1" \
    -H 'Accept-Encoding: gzip' -o /dev/null -w '%{size_download}' \
    "https://$sample_domain/index.html")"
  headers="$(curl -ksSI --resolve "$sample_domain:443:127.0.0.1" \
    -H 'Accept-Encoding: gzip' "https://$sample_domain/index.html" | tr -d '\r')"
  encoding="$(printf '%s\n' "$headers" | awk 'tolower($1)=="content-encoding:"{print $2; exit}')"
  vary="$(printf '%s\n' "$headers" | awk 'tolower($1)=="vary:"{sub(/^[^:]+:[ ]*/,""); print; exit}')"
  test "$actual_bytes" = "$expected_bytes"
  test "$encoding" = "gzip"
  [[ "$vary" == *"Accept-Encoding"* ]]
fi

trap - ERR
echo "static_gzip=enabled"
echo "gzip_pairs=$gzip_pairs"
echo "backup=$backup"
