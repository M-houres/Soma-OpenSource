#!/usr/bin/env bash
set -Eeuo pipefail
umask 027

export PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin

readonly OPS_COMPOSE=/opt/soma-ops/docker-compose.yml
readonly SIGNING_KEY=/etc/soma/soma-skills-prod-2.pem
readonly BACKUP_PASSPHRASE=/etc/soma/soma-backup-passphrase
readonly CONTAINER_UID=1000
readonly CONTAINER_MODE=640
readonly EVIDENCE_ROOT=/var/lib/soma-recovery

usage() {
  cat <<'EOF'
Usage: recover-soma-ops-secret-permissions.sh <apply|check>

apply  Restore only the two host secrets mounted into non-root containers to
       root:1000 mode 0640, recreate the Soma Ops application container, wait
       for health, and write a recovery evidence record.
check  Verify the two modes and the public health endpoints without changing
       anything.

Run apply from a root console or cloud break-glass session. It does not grant
sudo, alter sudoers, or change any other /etc/soma file.
EOF
}

die() {
  printf 'recover-soma-ops-secret-permissions: %s\n' "$*" >&2
  exit 1
}

require_root() {
  [[ ${EUID:-$(id -u)} -eq 0 ]] || die 'run this script as root'
}

check_file() {
  local path="$1" expected
  [[ -f "$path" && ! -L "$path" ]] || die "secret is missing or a symlink: $path"
  expected="0:${CONTAINER_UID} ${CONTAINER_MODE}"
  [[ "$(stat -c '%u:%g %a' -- "$path")" == "$expected" ]] \
    || die "unexpected owner/mode for $path: $(stat -c '%u:%g %a' -- "$path")"
}

check_all() {
  check_file "$SIGNING_KEY"
  check_file "$BACKUP_PASSPHRASE"
  printf 'signingKey=%s\n' "$(stat -c '%u:%g %a' -- "$SIGNING_KEY")"
  printf 'backupPassphrase=%s\n' "$(stat -c '%u:%g %a' -- "$BACKUP_PASSPHRASE")"
}

http_code() {
  curl --silent --show-error --location --max-time 10 --output /dev/null \
    --write-out '%{http_code}' "$1" 2>/dev/null || printf '000'
}

apply() {
  require_root
  [[ -f "$OPS_COMPOSE" && ! -L "$OPS_COMPOSE" ]] || die "missing compose file: $OPS_COMPOSE"
  check_file_owner_before() {
    local path="$1"
    [[ -f "$path" && ! -L "$path" ]] || die "secret is missing or a symlink: $path"
    [[ "$(stat -c '%u' -- "$path")" == '0' ]] || die "secret must be owned by root: $path"
  }
  check_file_owner_before "$SIGNING_KEY"
  check_file_owner_before "$BACKUP_PASSPHRASE"

  local stamp evidence before_key before_pass health deadline
  stamp="$(date -u +%Y%m%dT%H%M%SZ)"
  before_key="$(stat -c '%u:%g %a' -- "$SIGNING_KEY")"
  before_pass="$(stat -c '%u:%g %a' -- "$BACKUP_PASSPHRASE")"

  chown "root:${CONTAINER_UID}" -- "$SIGNING_KEY" "$BACKUP_PASSPHRASE"
  chmod "$CONTAINER_MODE" -- "$SIGNING_KEY" "$BACKUP_PASSPHRASE"
  check_all

  docker compose -f "$OPS_COMPOSE" up -d --force-recreate soma-ops
  deadline=$((SECONDS + 180))
  health=unhealthy
  while (( SECONDS < deadline )); do
    health="$(docker inspect --format '{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}' \
      "$(docker compose -f "$OPS_COMPOSE" ps -q soma-ops | head -n 1)" 2>/dev/null || printf 'missing')"
    [[ "$health" == 'healthy' || "$health" == 'running' ]] && break
    sleep 3
  done
  if [[ "$health" != 'healthy' && "$health" != 'running' ]]; then
    docker compose -f "$OPS_COMPOSE" logs --tail 40 soma-ops >&2 || true
    die "Soma Ops did not become healthy: $health"
  fi

  local healthz readyz homepage
  healthz="$(http_code https://soma.restin.top/healthz)"
  readyz="$(http_code https://soma.restin.top/readyz)"
  homepage="$(http_code https://soma.restin.top/)"
  [[ "$healthz" == '200' && "$readyz" == '200' ]] \
    || die "public endpoints are not healthy: homepage=$homepage healthz=$healthz readyz=$readyz"

  install -d -m 0700 -o root -g root "$EVIDENCE_ROOT"
  evidence="${EVIDENCE_ROOT}/secret-permission-recovery-${stamp}.json"
  jq -n \
    --arg recoveredAt "$stamp" \
    --arg signingKeyBefore "$before_key" \
    --arg backupPassphraseBefore "$before_pass" \
    --arg signingKeyAfter "$(stat -c '%u:%g %a' -- "$SIGNING_KEY")" \
    --arg backupPassphraseAfter "$(stat -c '%u:%g %a' -- "$BACKUP_PASSPHRASE")" \
    --arg health "$health" \
    --arg homepage "$homepage" \
    --arg healthz "$healthz" \
    --arg readyz "$readyz" \
    '{
      schema: "soma-secret-permission-recovery/v1",
      recoveredAt: $recoveredAt,
      mode: "root:1000 0640",
      signingKey: {before: $signingKeyBefore, after: $signingKeyAfter},
      backupPassphrase: {before: $backupPassphraseBefore, after: $backupPassphraseAfter},
      containerHealth: $health,
      public: {homepage: $homepage, healthz: $healthz, readyz: $readyz}
    }' > "$evidence"
  chmod 0600 "$evidence"
  printf 'recovery=passed\n'
  printf 'evidence=%s\n' "$evidence"
  printf 'evidence_sha256=%s\n' "$(sha256sum -- "$evidence" | awk '{print $1}')"
}

check() {
  require_root
  check_all
  local homepage healthz readyz
  homepage="$(http_code https://soma.restin.top/)"
  healthz="$(http_code https://soma.restin.top/healthz)"
  readyz="$(http_code https://soma.restin.top/readyz)"
  printf 'public_homepage=%s\n' "$homepage"
  printf 'public_healthz=%s\n' "$healthz"
  printf 'public_readyz=%s\n' "$readyz"
  [[ "$healthz" == '200' && "$readyz" == '200' ]] || exit 1
}

main() {
  [[ $# -eq 1 ]] || {
    usage
    exit 2
  }
  case "$1" in
    apply) apply ;;
    check) check ;;
    help | --help | -h) usage ;;
    *) usage >&2; exit 2 ;;
  esac
}

main "$@"
