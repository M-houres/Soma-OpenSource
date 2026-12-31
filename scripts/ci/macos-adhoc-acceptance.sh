#!/usr/bin/env bash
# Ad-hoc macOS acceptance for Soma candidate artifacts.
#
# This script never signs, notarizes, or publishes anything. It records what an ad-hoc
# candidate actually does so a blocker cannot be mistaken for a finished release.
#
# Usage:
#   scripts/ci/macos-adhoc-acceptance.sh \
#     --artifact-dir <dir with one *-mac-x64.dmg and one *-mac-x64.zip> \
#     --evidence-dir <dir for logs and summary> \
#     [--arch x64|arm64] [--expect-version <version>] [--node <node binary>]
set -euo pipefail

die() {
  printf 'macos-adhoc-acceptance: %s\n' "$*" >&2
  exit 1
}

usage() {
  sed -n '6,12p' "$0"
}

artifact_dir=""
evidence_dir=""
arch=""
expect_version=""
node_bin="${NODE_BIN:-}"
STABLE_BASE="https://${STABLE_HOST:-soma.restin.top}/app/stable"

while [ "$#" -gt 0 ]; do
  case "$1" in
    --artifact-dir) artifact_dir="${2:-}"; shift 2 ;;
    --evidence-dir) evidence_dir="${2:-}"; shift 2 ;;
    --arch) arch="${2:-}"; shift 2 ;;
    --expect-version) expect_version="${2:-}"; shift 2 ;;
    --node) node_bin="${2:-}"; shift 2 ;;
    -h|--help) usage; exit 0 ;;
    *) die "unknown argument: $1" ;;
  esac
done

[ "$(uname -s)" = "Darwin" ] || die "this acceptance script runs on macOS only"
[ -n "$artifact_dir" ] || die "--artifact-dir is required"
[ -d "$artifact_dir" ] || die "artifact directory not found: $artifact_dir"

host_arch="$(uname -m)"
[ -n "$arch" ] || { [ "$host_arch" = "arm64" ] && arch=arm64 || arch=x64; }
case "$arch" in
  x64) [ "$host_arch" = "x86_64" ] || die "x64 artifact acceptance requires an x86_64 host (host=$host_arch)" ;;
  arm64) [ "$host_arch" = "arm64" ] || die "arm64 artifact acceptance requires an arm64 host (host=$host_arch)" ;;
  *) die "unsupported arch: $arch" ;;
esac

[ -n "$node_bin" ] || {
  for candidate in "$HOME/soma-test-tools/node-v24/bin/node" "$(command -v node 2>/dev/null || true)"; do
    if [ -n "$candidate" ] && "$candidate" --version >/dev/null 2>&1; then node_bin="$candidate"; break; fi
  done
}
[ -n "$node_bin" ] || die "Node.js is required for JSON assertions; pass --node or install Node 24"

stamp="$(date -u +%Y%m%dT%H%M%SZ)"
[ -n "$evidence_dir" ] || evidence_dir="$PWD/mac-acceptance-$stamp"
mkdir -p "$evidence_dir"
evidence_dir="$(cd "$evidence_dir" && pwd)"

root="$(mktemp -d "${TMPDIR:-/tmp}/soma-mac-acceptance.XXXXXX")"
mount="$root/dmg-mount"
installed="$root/installed"
extracted="$root/zip-extracted"
storage="$root/storage"
user_data="$root/user-data"
quarantine_dmg="$root/quarantine.dmg"
launch_pid=""
mounted=0

cleanup() {
  if [ -n "$launch_pid" ] && kill -0 "$launch_pid" 2>/dev/null; then
    kill -9 "$launch_pid" 2>/dev/null || true
  fi
  if [ "$mounted" = "1" ]; then
    hdiutil detach -force "$mount" >/dev/null 2>&1 || true
  fi
  rm -rf "$root"
}
trap cleanup EXIT

find_one() {
  local pattern="$1"
  local found=()
  while IFS= read -r item; do found+=("$item"); done < <(
    find "$artifact_dir" -maxdepth 1 -type f -name "$pattern" | sort
  )
  [ "${#found[@]}" -eq 1 ] || die "expected exactly one $pattern in $artifact_dir, found ${#found[@]}"
  printf '%s\n' "${found[0]}"
}

find_optional() {
  local pattern="$1"
  local found=()
  while IFS= read -r item; do found+=("$item"); done < <(
    find "$artifact_dir" -maxdepth 1 -type f -name "$pattern" | sort
  )
  [ "${#found[@]}" -le 1 ] || die "expected at most one $pattern in $artifact_dir, found ${#found[@]}"
  [ "${#found[@]}" -eq 0 ] || printf '%s\n' "${found[0]}"
}

dmg="$(find_one "*-mac-$arch.dmg")"
zip="$(find_optional "*-mac-$arch.zip")"
dmg_name="$(basename "$dmg")"
zip_name=""
[ -z "$zip" ] || zip_name="$(basename "$zip")"
version="$(printf '%s' "$dmg_name" | sed -E "s/^Soma-(.+)-mac-$arch\\.dmg$/\\1/")"
[ -n "$version" ] && [ "$version" != "$dmg_name" ] || die "cannot derive version from $dmg_name"
if [ -n "$expect_version" ] && [ "$expect_version" != "$version" ]; then
  die "artifact version $version does not match expected $expect_version"
fi

{
  printf 'captured_at=%s\n' "$stamp"
  printf 'host_arch=%s\n' "$host_arch"
  printf 'artifact_arch=%s\n' "$arch"
  printf 'artifact_version=%s\n' "$version"
  printf 'artifact_dir=%s\n' "$artifact_dir"
} >"$evidence_dir/environment.txt"
sw_vers >>"$evidence_dir/environment.txt"
uname -a >>"$evidence_dir/environment.txt"
system_profiler SPHardwareDataType | sed -n '1,12p' >>"$evidence_dir/environment.txt"

if [ -n "$zip" ]; then
  shasum -a 256 "$dmg" "$zip" | tee "$evidence_dir/SHA256SUMS.txt"
else
  shasum -a 256 "$dmg" | tee "$evidence_dir/SHA256SUMS.txt"
fi

status_hdiutil=fail
if hdiutil verify "$dmg" >"$evidence_dir/hdiutil-verify.txt" 2>&1; then
  status_hdiutil=pass
fi

mkdir -p "$mount" "$installed" "$extracted" "$storage" "$user_data"
hdiutil attach -nobrowse -readonly -mountpoint "$mount" "$dmg" >"$evidence_dir/hdiutil-attach.txt" 2>&1
mounted=1
source_app="$(find "$mount" -maxdepth 1 -type d -name '*.app' | head -n 1)"
[ -n "$source_app" ] || die "no .app bundle inside $dmg_name"
ditto "$source_app" "$installed/Soma.app"
hdiutil detach "$mount" >>"$evidence_dir/hdiutil-attach.txt" 2>&1
mounted=0
app="$installed/Soma.app"

zip_app=""
if [ -n "$zip" ]; then
  ditto -x -k "$zip" "$extracted"
  zip_app="$(find "$extracted" -maxdepth 1 -type d -name '*.app' | head -n 1)"
  [ -n "$zip_app" ] || die "no .app bundle inside $zip_name"
fi

set +e
codesign -dv --verbose=4 "$app" >"$evidence_dir/codesign-dv.txt" 2>&1
codesign_dv=$?
codesign --verify --deep --strict --verbose=4 "$app" >"$evidence_dir/codesign-verify.txt" 2>&1
codesign_verify=$?
cp "$dmg" "$quarantine_dmg"
xattr -w com.apple.quarantine "0081;00000000;Safari;" "$quarantine_dmg" 2>/dev/null
spctl --assess --type open --context context:primary-signature --verbose=4 "$quarantine_dmg" >"$evidence_dir/spctl-dmg.txt" 2>&1
spctl_dmg=$?
spctl --assess --type execute --verbose=4 "$app" >"$evidence_dir/spctl-app.txt" 2>&1
spctl_app=$?
set -e

team_id="$(sed -n 's/^TeamIdentifier=//p' "$evidence_dir/codesign-dv.txt" | head -n 1)"
[ -n "$team_id" ] || team_id="not-present"

app_executable=""
for candidate in "$app/Contents/MacOS/Soma" "$app/Contents/MacOS/Open-Science"; do
  if [ -x "$candidate" ]; then app_executable="$candidate"; break; fi
done
[ -n "$app_executable" ] || die "packaged macOS executable is missing from $app"

resources="$app/Contents/Resources"
resource_status=pass
for required in \
  "$resources/app.asar" \
  "$resources/micromamba" \
  "$resources/node-runtime/node" \
  "$resources/node-runtime/version.json" \
  "$resources/icon.icns" \
  "$resources/app.asar.unpacked/node_modules/@aipoch/process-tree-native/build/Release/process_tree_native.node"; do
  if [ ! -e "$required" ]; then
    printf 'missing %s\n' "$required" >>"$evidence_dir/resources.txt"
    resource_status=fail
  else
    printf 'present %s\n' "$required" >>"$evidence_dir/resources.txt"
  fi
done
prisma_root="$resources/backend/resources/prisma-client"
if [ -d "$prisma_root" ]; then
  (cd "$prisma_root" && ls -1 | grep '^libquery_engine' || true) | sort >"$evidence_dir/prisma-engines.txt"
else
  : >"$evidence_dir/prisma-engines.txt"
  resource_status=fail
fi
engine_count="$(wc -l <"$evidence_dir/prisma-engines.txt" | tr -d ' ')"
if [ "$engine_count" != "1" ]; then
  resource_status=fail
elif [ "$arch" = "x64" ] && ! grep -q '^libquery_engine-darwin\.dylib\.node$' "$evidence_dir/prisma-engines.txt"; then
  resource_status=fail
elif [ "$arch" = "arm64" ] && ! grep -q '^libquery_engine-darwin-arm64\.dylib\.node$' "$evidence_dir/prisma-engines.txt"; then
  resource_status=fail
fi

record_storage() {
  local label="$1"
  find "$storage" -type f | sort | sed "s#^$root/##" >"$evidence_dir/$label-storage-files.txt"
}

stop_launch() {
  if [ -n "$launch_pid" ] && kill -0 "$launch_pid" 2>/dev/null; then
    kill -9 "$launch_pid" 2>/dev/null || true
  fi
  launch_pid=""
}

launch_app() {
  local label="$1" bundle="$2" storage_root="$3" profile="$4"
  local executable=""
  for candidate in "$bundle/Contents/MacOS/Soma" "$bundle/Contents/MacOS/Open-Science"; do
    if [ -x "$candidate" ]; then executable="$candidate"; break; fi
  done
  [ -n "$executable" ] || return 1
  launch_pid=""
  OPEN_SCIENCE_E2E_STORAGE_ROOT="$storage_root" \
  OPEN_SCIENCE_E2E_NATIVE_SHELL_CERTIFICATION=1 \
    "$executable" \
      "--user-data-dir=$profile" --open-science-headless --serve=0 \
      >"$evidence_dir/$label.log" 2>&1 &
  launch_pid=$!
  local deadline=$((SECONDS + 120)) url=""
  while [ "$SECONDS" -lt "$deadline" ]; do
    url="$(sed -n 's/.*\(Soma\|Open-Science\) Web: \(http:\/\/127\.0\.0\.1:[0-9][0-9]*\/\?[^ ]*\).*/\2/p' "$evidence_dir/$label.log" | tr -d '\r' | tail -n 1)"
    [ -n "$url" ] && break
    kill -0 "$launch_pid" 2>/dev/null || { stop_launch; return 1; }
    sleep 0.5
  done
  [ -n "$url" ] || { stop_launch; return 1; }
  local origin="" token=""
  case "$url" in
    *\?*) origin="${url%%\?*}"; token="${url#*\?}" ;;
    *) origin="${url%/}" ;;
  esac
  if [ -z "$token" ]; then
    local auth_deadline=$((SECONDS + 30)) port="" file_token=""
    while [ "$SECONDS" -lt "$auth_deadline" ]; do
      if [ -s "$storage_root/web-service.json" ] && [ -s "$storage_root/web-token" ]; then
        port="$("$node_bin" -e 'const fs = require("node:fs"); const value = JSON.parse(fs.readFileSync(process.argv[1], "utf8")); process.stdout.write(String(value.port ?? ""))' "$storage_root/web-service.json" 2>/dev/null || true)"
        file_token="$(cat "$storage_root/web-token" 2>/dev/null || true)"
        if [ -n "$port" ] && [ "${#file_token}" -ge 32 ]; then
          origin="http://127.0.0.1:$port"
          token="token=$file_token"
          break
        fi
      fi
      sleep 0.5
    done
    [ -n "$token" ] || { stop_launch; return 1; }
  fi
  if ! curl -fsS --max-time 20 "$origin/api/bootstrap?$token" >"$evidence_dir/$label-bootstrap.json"; then
    stop_launch
    return 1
  fi
  if ! "$node_bin" -e '
    const fs = require("node:fs")
    const value = JSON.parse(fs.readFileSync(process.argv[1], "utf8"))
    if (!["Soma", "Open-Science"].includes(value.appName)) throw new Error("unexpected appName")
    if (value.platform !== "darwin") throw new Error("unexpected platform")
    if (process.argv[2] && value.appVersion !== process.argv[2]) throw new Error("unexpected appVersion")
    console.log(JSON.stringify({ appName: value.appName, appVersion: value.appVersion, platform: value.platform }))
  ' "$evidence_dir/$label-bootstrap.json" "$version" >>"$evidence_dir/$label-bootstrap-assert.txt"; then
    stop_launch
    return 1
  fi
  local certification="$storage_root/native-shell-certification.json"
  local certification_deadline=$((SECONDS + 20))
  while [ ! -s "$certification" ] && [ "$SECONDS" -lt "$certification_deadline" ]; do
    sleep 0.5
  done
  if ! "$node_bin" -e '
    const fs = require("node:fs")
    const value = JSON.parse(fs.readFileSync(process.argv[1], "utf8"))
    if (value.status !== "passed") throw new Error("native shell certification did not pass")
    console.log(JSON.stringify({ status: value.status }))
  ' "$certification" >>"$evidence_dir/$label-native-shell.txt" 2>&1; then
    stop_launch
    return 1
  fi
  record_storage "$label"
  if ! curl -fsS --max-time 20 -X POST "$origin/api/shutdown?$token" >"$evidence_dir/$label-shutdown.txt" 2>&1; then
    stop_launch
    return 1
  fi
  local exit_deadline=$((SECONDS + 60))
  while kill -0 "$launch_pid" 2>/dev/null; do
    [ "$SECONDS" -lt "$exit_deadline" ] || { stop_launch; return 1; }
    sleep 0.5
  done
  set +e
  wait "$launch_pid"
  local code=$?
  set -e
  launch_pid=""
  return "$code"
}

status_fresh=fail
if launch_app launch-1 "$app" "$storage" "$user_data"; then status_fresh=pass; fi
first_files="$evidence_dir/launch-1-storage-files.txt"

status_reopen=fail
if launch_app launch-2 "$app" "$storage" "$user_data"; then status_reopen=pass; fi
if [ "$status_reopen" = "pass" ]; then
  diff -u "$first_files" "$evidence_dir/launch-2-storage-files.txt" >"$evidence_dir/storage-reopen-diff.txt" || true
fi

status_uninstall=fail
mkdir -p "$root/reinstall-source"
ditto "$app" "$root/reinstall-source/Soma.app"
reinstall_app="${zip_app:-$root/reinstall-source/Soma.app}"
rm -rf "$installed/Soma.app"
if [ -d "$storage" ] && [ -s "$evidence_dir/launch-2-storage-files.txt" ]; then
  status_uninstall=pass
fi
printf 'removed installed app; retained storage entries=%s\n' \
  "$(wc -l <"$evidence_dir/launch-2-storage-files.txt" | tr -d ' ')" >"$evidence_dir/uninstall.txt"

status_reinstall=fail
if launch_app launch-3 "$reinstall_app" "$storage" "$user_data"; then status_reinstall=pass; fi
diff -u "$first_files" "$evidence_dir/launch-3-storage-files.txt" >"$evidence_dir/storage-reinstall-diff.txt" 2>&1 || true

stable_version_http="$(curl -sS -o "$evidence_dir/stable-version.json" -w '%{http_code}' --max-time 20 "$STABLE_BASE/version.json" 2>/dev/null || printf '000')"
latest_mac_http="$(curl -sS -o "$evidence_dir/latest-mac.yml" -w '%{http_code}' --max-time 20 "$STABLE_BASE/latest-mac.yml" 2>/dev/null || printf '000')"

exit_code=1
if [ "$status_fresh" = "pass" ] && [ "$status_reopen" = "pass" ] && \
   [ "$status_reinstall" = "pass" ] && [ "$status_uninstall" = "pass" ] && \
   [ "$resource_status" = "pass" ] && \
   [ "$status_hdiutil" = "pass" ]; then
  exit_code=0
fi

{
  printf '# macOS ad-hoc acceptance %s\n\n' "$stamp"
  printf '> 结论：**非正式发布候选（ad-hoc）**。本报告不代表 Developer ID 签名或公证通过。\n\n'
  printf '| 项目 | 结果 | 证据 |\n| --- | --- | --- |\n'
  printf '| 宿主机 | %s / macOS %s | `environment.txt` |\n' "$host_arch" "$(sw_vers -productVersion)"
  printf '| 产物版本 | %s | `SHA256SUMS.txt` |\n' "$version"
  printf '| ZIP 产物 | %s | `SHA256SUMS.txt` |\n' "${zip_name:-未提供（仅验收 DMG）}"
  printf '| DMG 完整性 | %s | `hdiutil-verify.txt` |\n' "$status_hdiutil"
  printf '| 资源齐全 | %s | `resources.txt`, `prisma-engines.txt` |\n' "$resource_status"
  printf '| ad-hoc 签名元数据 | TeamIdentifier=%s | `codesign-dv.txt` |\n' "$team_id"
  printf '| codesign 完整性 | exit=%s | `codesign-verify.txt` |\n' "$codesign_verify"
  printf '| Gatekeeper DMG | exit=%s（ad-hoc 预期被拒） | `spctl-dmg.txt` |\n' "$spctl_dmg"
  printf '| Gatekeeper App | exit=%s（ad-hoc 预期被拒） | `spctl-app.txt` |\n' "$spctl_app"
  printf '| 首次启动 + bootstrap + shutdown | %s | `launch-1.log` |\n' "$status_fresh"
  printf '| 同数据重开 | %s | `launch-2.log` |\n' "$status_reopen"
  printf '| 卸载后数据保留 | %s | `uninstall.txt` |\n' "$status_uninstall"
  printf '| 重装后复用数据 | %s | `launch-3.log` |\n' "$status_reinstall"
  printf '| 稳定通道 version.json | HTTP %s | `stable-version.json` |\n' "$stable_version_http"
  printf '| 稳定通道 latest-mac.yml | HTTP %s | `latest-mac.yml` |\n' "$latest_mac_http"
  printf '\n## 未覆盖\n\n'
  printf -- '- 未验证 Developer ID / 公证：本机没有 Apple 凭据，产物为 ad-hoc。\n'
  printf -- '- 未验证真实自动更新：ad-hoc 构建不会选择 electron-updater（无 TeamIdentifier），且首个 macOS 版本没有旧版可升级。\n'
  printf -- '- Documents/网络权限弹窗需要登录图形会话人工确认；本次只记录 headless 启动与端点状态。\n'
} >"$evidence_dir/SUMMARY.md"

printf 'macos-adhoc-acceptance: %s (evidence: %s)\n' \
  "$([ "$exit_code" = "0" ] && echo PASS || echo FAIL)" "$evidence_dir"
exit "$exit_code"
