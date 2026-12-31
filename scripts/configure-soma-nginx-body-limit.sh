#!/usr/bin/env bash
set -euo pipefail

# The model gateway carries the whole conversation on every call. Nginx's stock
# client_max_body_size of 1 MiB rejected real Sessions with an HTML 413 before Fastify could answer
# with a structured error. Keep the origin generous (24 MiB by default) so a direct deployment, or a
# CDN whose request-body limit has been raised, never loses the request before the app sees it.
#
# Location-level directives win over the server-level one, so this script rewrites every
# client_max_body_size inside the matching server block, not just the top-level directive. Other
# virtual hosts (ops, alerts) keep their stricter limits.
#
# Measured 2026-11-27: the public ESA edge passed 20 MiB POST bodies; the earlier 2 MiB HTML 413
# came from this file. The gateway's own Fastify limit (16 MiB) is the remaining ceiling and answers
# with structured JSON, so the desktop client budgets below that instead of this limit.

CONFIG="${SOMA_NGINX_CONFIG:-/etc/nginx/conf.d/soma.conf}"
BODY_LIMIT="${SOMA_NGINX_BODY_LIMIT:-24m}"
SERVER_NAME="${SOMA_NGINX_SERVER_NAME:-soma.restin.top}"

if [[ "$(id -u)" -ne 0 ]]; then
  echo "configure-soma-nginx-body-limit: must run as root" >&2
  exit 1
fi

if [[ ! -f "$CONFIG" ]]; then
  echo "configure-soma-nginx-body-limit: missing $CONFIG" >&2
  exit 1
fi

if ! command -v python3 >/dev/null 2>&1; then
  echo "configure-soma-nginx-body-limit: python3 is required" >&2
  exit 1
fi

if ! [[ "$BODY_LIMIT" =~ ^[0-9]+[kKmM]?$ ]]; then
  echo "configure-soma-nginx-body-limit: invalid size '$BODY_LIMIT' (expected e.g. 24m)" >&2
  exit 1
fi

rewrite_body_limit() {
  python3 - "$CONFIG" "$BODY_LIMIT" "$SERVER_NAME" "$1" <<'PY'
import re
import sys

path, value, server_name, mode = sys.argv[1], sys.argv[2], sys.argv[3], sys.argv[4]
managed_begin = "# soma-body-limit managed begin"
managed_end = "# soma-body-limit managed end"

original = open(path, encoding="utf-8").read()
lines = original.splitlines()

# Drop a previous managed block so re-running replaces rather than duplicates it.
cleaned = []
skipping = False
for line in lines:
    stripped = line.strip()
    if stripped == managed_begin:
        skipping = True
        continue
    if stripped == managed_end:
        skipping = False
        continue
    if not skipping:
        cleaned.append(line)
lines = cleaned


def top_level_server_blocks(source):
    blocks = []
    depth = 0
    start = None
    for index, line in enumerate(source):
        code = line.split("#", 1)[0]
        if depth == 0 and re.match(r"^\s*server\s*\{", line):
            start = index
        depth += code.count("{") - code.count("}")
        if start is not None and depth == 0:
            blocks.append((start, index))
            start = None
    return blocks


blocks = []
for block_start, block_end in top_level_server_blocks(lines):
    block_text = "\n".join(lines[block_start : block_end + 1])
    if server_name in block_text:
        blocks.append((block_start, block_end))

if not blocks:
    raise SystemExit(
        f"configure-soma-nginx-body-limit: no server block declares {server_name}"
    )

limit_directive = re.compile(r"^\s*client_max_body_size\s+[^;]+;\s*$")
buffer_directive = re.compile(r"^\s*client_body_buffer_size\s+[^;]+;\s*$")

replacements = {}
insertions = {}
limit_sites = 0

for block_start, block_end in blocks:
    depth = 1
    depth_one_lines = []
    limit_lines = []
    has_depth_one_buffer = False

    for index in range(block_start + 1, block_end):
        line = lines[index]
        code = line.split("#", 1)[0]
        if depth == 1:
            depth_one_lines.append(index)
            if buffer_directive.match(code):
                has_depth_one_buffer = True
        if limit_directive.match(code):
            limit_lines.append(index)
        depth += code.count("{") - code.count("}")

    for index in limit_lines:
        indent = re.match(r"^\s*", lines[index]).group(0)
        replacements[index] = f"{indent}client_max_body_size {value};"
    limit_sites += len(limit_lines)

    if not limit_lines:
        indent = re.match(r"^\s*", lines[block_start]).group(0) + "    "
        inserted = [f"{indent}{managed_begin}", f"{indent}client_max_body_size {value};"]
        if not has_depth_one_buffer:
            inserted.append(f"{indent}client_body_buffer_size 2m;")
        inserted.append(f"{indent}{managed_end}")
        insertions[block_start] = inserted
        limit_sites += 1
    elif not has_depth_one_buffer:
        indent = re.match(r"^\s*", lines[depth_one_lines[0]]).group(0) if depth_one_lines else "    "
        anchor = next(
            (index for index in limit_lines if index in depth_one_lines), depth_one_lines[0]
        )
        if anchor >= 0:
            insertions.setdefault(anchor, []).append(
                f"{indent}client_body_buffer_size 2m;"
            )

output = []
for index, line in enumerate(lines):
    output.append(replacements.get(index, line))
    output.extend(insertions.get(index, []))

updated = "\n".join(output) + ("\n" if original.endswith("\n") else "")
changed = updated != original
if mode == "--check":
    raise SystemExit(0 if not changed else 1)
if changed:
    open(path, "w", encoding="utf-8").write(updated)
print(f"servers={len(blocks)} directives={limit_sites} changed={changed}")
PY
}

if rewrite_body_limit --check; then
  echo "configure-soma-nginx-body-limit: already configured ($BODY_LIMIT)"
  exit 0
fi

stamp="$(date -u +%Y%m%dT%H%M%SZ)"
backup="${CONFIG}.bak-body-limit-${stamp}"
cp -p "$CONFIG" "$backup"

summary="$(rewrite_body_limit --write)"

if ! rewrite_body_limit --check; then
  cp -p "$backup" "$CONFIG"
  echo "configure-soma-nginx-body-limit: rewrite incomplete; restored $backup" >&2
  exit 1
fi

if ! nginx -t; then
  cp -p "$backup" "$CONFIG"
  echo "configure-soma-nginx-body-limit: nginx -t failed; restored $backup" >&2
  exit 1
fi

systemctl reload nginx

echo "configure-soma-nginx-body-limit: applied"
echo "backup=$backup"
echo "config=$CONFIG"
echo "body_limit=$BODY_LIMIT"
echo "$summary"
