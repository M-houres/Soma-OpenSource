#!/usr/bin/env bash
set -Eeuo pipefail
export PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
umask 027

readonly CONFIG="${1:-/etc/nginx/conf.d/soma.conf}"
readonly MARKER='location = /v1/desktop/health-events {'

[[ ${EUID:-$(id -u)} -eq 0 ]] || { echo 'must run as root' >&2; exit 1; }
[[ -f "$CONFIG" && ! -L "$CONFIG" ]] || { echo "missing Nginx config: $CONFIG" >&2; exit 1; }

if grep -Fq "$MARKER" "$CONFIG"; then
  echo 'healthEventsAccessLog=already-off'
  exit 0
fi

stamp="$(date -u +%Y%m%dT%H%M%SZ)"
backup="${CONFIG}.bak.${stamp}"
install -m 0600 -o root -g root -- "$CONFIG" "$backup"

python3 - "$CONFIG" <<'PY'
import pathlib
import sys

path = pathlib.Path(sys.argv[1])
text = path.read_text(encoding="utf-8")
anchor = "\n    location ^~ /v1/ {\n"
block = '''
    # Anonymous Desktop health receipts. The application stores no account, IP or free-form
    # payload; keep the edge access log from becoming a second copy of the client address.
    location = /v1/desktop/health-events {
        access_log off;
        proxy_pass http://127.0.0.1:8088;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $remote_addr;
        proxy_read_timeout 60s;
        client_max_body_size 1m;
    }
'''
if text.count(anchor) != 1:
    raise SystemExit(f"expected exactly one /v1/ location anchor, found {text.count(anchor)}")
if "location = /v1/desktop/health-events" in text:
    raise SystemExit("health-events location already exists in an unexpected form")
path.write_text(text.replace(anchor, block + anchor, 1), encoding="utf-8")
PY

if ! nginx -t; then
  install -m 0644 -o root -g root -- "$backup" "$CONFIG"
  nginx -t >/dev/null 2>&1 || true
  echo 'nginx validation failed; restored the previous config' >&2
  exit 1
fi

systemctl reload nginx.service
code="$(curl -sS -o /dev/null -w '%{http_code}' -X POST \
  -H 'content-type: application/json' \
  --data '{}' https://soma.restin.top/v1/desktop/health-events || true)"
case "$code" in
  400|422|429) ;;
  *) echo "unexpected anonymous endpoint response after reload: HTTP $code" >&2; exit 1 ;;
esac

printf 'healthEventsAccessLog=off\n'
printf 'config=%s\n' "$CONFIG"
printf 'backup=%s\n' "$backup"
printf 'probeStatus=%s\n' "$code"
