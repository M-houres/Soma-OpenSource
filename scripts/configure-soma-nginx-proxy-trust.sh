#!/usr/bin/env bash
set -euo pipefail

# Nginx is the only public ingress for soma-ops. Overwrite, never append, the client-supplied
# X-Forwarded-For header so Fastify's trustProxy mode cannot be steered by callers. Appending
# with $proxy_add_x_forwarded_for lets an attacker rotate the header and evade per-IP limits.
# Health endpoints are proxied too, so they must carry the same overwritten header.

CONFIG="${SOMA_NGINX_CONFIG:-/etc/nginx/conf.d/soma.conf}"

if [[ "$(id -u)" -ne 0 ]]; then
  echo "configure-soma-nginx-proxy-trust: must run as root" >&2
  exit 1
fi

if [[ ! -f "$CONFIG" ]]; then
  echo "configure-soma-nginx-proxy-trust: missing $CONFIG" >&2
  exit 1
fi

if ! command -v python3 >/dev/null 2>&1; then
  echo "configure-soma-nginx-proxy-trust: python3 is required" >&2
  exit 1
fi

normalize_forwarded_for() {
  python3 - "$CONFIG" "$1" <<'PY'
import re
import sys

path, mode = sys.argv[1], sys.argv[2]
text = open(path, encoding="utf-8").read()

text, replaced = re.subn(
    r"proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;",
    "proxy_set_header X-Forwarded-For $remote_addr;",
    text,
)

lines = text.splitlines(keepends=True)
output = []
added = 0
index = 0
while index < len(lines):
    line = lines[index]
    if re.match(r"\s*location = /(healthz|readyz) \{", line):
        block = [line]
        index += 1
        while index < len(lines) and lines[index].strip() != "}":
            block.append(lines[index])
            index += 1
        closing = lines[index] if index < len(lines) else "    }\n"
        if not any("X-Forwarded-For" in item for item in block):
            block.append("        proxy_set_header X-Forwarded-For $remote_addr;\n")
            added += 1
        output.extend(block)
        output.append(closing)
        index += 1
        continue
    output.append(line)
    index += 1

normalized = "".join(output)
changes = replaced + added
print(f"replace={replaced} add={added}")
if mode == "--check":
    raise SystemExit(0 if changes == 0 else 1)
if changes:
    open(path, "w", encoding="utf-8").write(normalized)
PY
}

if normalize_forwarded_for --check; then
  echo "configure-soma-nginx-proxy-trust: already hardened"
  exit 0
fi

stamp="$(date -u +%Y%m%dT%H%M%SZ)"
backup="${CONFIG}.bak-proxy-trust-${stamp}"
cp -p "$CONFIG" "$backup"

normalize_forwarded_for --write

if grep -Fq 'proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;' "$CONFIG"; then
  cp -p "$backup" "$CONFIG"
  echo "configure-soma-nginx-proxy-trust: rewrite incomplete; restored $backup" >&2
  exit 1
fi

remote_addr_count="$(grep -Fc 'proxy_set_header X-Forwarded-For $remote_addr;' "$CONFIG")"
if [[ "$remote_addr_count" -lt 10 ]]; then
  cp -p "$backup" "$CONFIG"
  echo "configure-soma-nginx-proxy-trust: expected at least 10 overwritten headers, found $remote_addr_count; restored $backup" >&2
  exit 1
fi

if ! nginx -t; then
  cp -p "$backup" "$CONFIG"
  echo "configure-soma-nginx-proxy-trust: nginx -t failed; restored $backup" >&2
  exit 1
fi

systemctl reload nginx

echo "configure-soma-nginx-proxy-trust: applied"
echo "backup=$backup"
echo "config=$CONFIG"
echo "proxy_add_count=$(grep -Fc 'proxy_add_x_forwarded_for' "$CONFIG" || true)"
echo "remote_addr_count=$remote_addr_count"
