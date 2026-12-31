# Soma Ops backup deployment

This directory contains the isolated host timer and Compose file for the encrypted PostgreSQL backup. It is not installed automatically.

## Application image

`docker-compose.production-g4.yml` requires an explicit image tag. Never deploy a floating or stale tag:

```bash
export SOMA_OPS_IMAGE_TAG=20261028-alerting-r1
docker compose -f deploy/docker-compose.production-g4.yml config >/dev/null
docker compose -f deploy/docker-compose.production-g4.yml up -d soma-ops
```

The application container runs as `node`, uses a read-only root filesystem, drops all Linux capabilities and enables `no-new-privileges`. Only `/tmp` and the declared case-package volume are writable. The image pre-creates `/data/case-packages` with `node` ownership so a fresh named volume is writable.

Before switching images, record the current image ID, keep the previous tag for rollback, and verify `/healthz`, `/readyz`, `/v1/catalog/packages` and the admin login page after startup.

The production deployment uses a separate `/opt/soma-ops-backup` checkout so the backup container can join the existing `soma-ops_default` Docker network without recreating or restarting the live application. The file `docker-compose.backup.yml` must be run from that checkout.

## Prerequisites

- The service runs from `/opt/soma-ops-backup` and reads a root-owned, minimal `DATABASE_URL` file from `/etc/soma/soma-backup.env`; it does not load the application's full `.env` into the backup container.
- `docker compose` must be available at `/usr/bin/docker`.
- The backup image must already be built with `docker compose -f deploy/docker-compose.backup.yml build backup`.
- `soma_ops_backups` is an external persistent volume so Compose operations cannot recreate or remove backups. The systemd unit runs `docker volume create soma_ops_backups` before each backup, which is idempotent.
- A passphrase file must exist outside the repository and be readable only by the backup container group (gid 1000): `0640 root:1000`. Do not use `0600 root:root`; the non-root container cannot read it.
- The passphrase must also be stored off-host in a password manager or sealed recovery record. A copy only on the same server is not disaster recovery.

Create the secret without printing it into shell history:

```bash
install -d -m 700 /etc/soma
umask 077
openssl rand -base64 48 > /etc/soma/soma-backup-passphrase
chown root:1000 /etc/soma/soma-backup-passphrase
chmod 640 /etc/soma/soma-backup-passphrase
```

Create a minimal connection file without printing the database password. The URL-encoding step is required when the existing password contains URI-reserved characters:

```bash
install -d -m 700 /etc/soma
umask 077
python3 - <<'PY'
import pathlib
import subprocess
import urllib.parse

env = subprocess.check_output(
    ['docker', 'inspect', '--format', '{{range .Config.Env}}{{println .}}{{end}}',
     'soma-ops-postgres-1'],
    text=True,
)
values = dict(line.split('=', 1) for line in env.splitlines() if '=' in line)
password = urllib.parse.quote(values['POSTGRES_PASSWORD'], safe='')
pathlib.Path('/etc/soma/soma-backup.env').write_text(
    f'DATABASE_URL=postgres://soma:{password}@soma-ops-postgres-1:5432/soma_ops\n'
)
PY
chmod 600 /etc/soma/soma-backup.env
```

The systemd unit supplies `SOMA_BACKUP_PASSPHRASE_FILE=/etc/soma/soma-backup-passphrase`.

## Install

```bash
cd /opt/soma-ops-backup
docker compose -f deploy/docker-compose.backup.yml build backup
install -m 644 deploy/soma-ops-backup.service /etc/systemd/system/soma-ops-backup.service
install -m 644 deploy/soma-ops-backup.timer /etc/systemd/system/soma-ops-backup.timer
systemctl daemon-reload
systemctl enable --now soma-ops-backup.timer
systemctl start soma-ops-backup.service
systemctl status soma-ops-backup.service --no-pager
```

## Verify

```bash
cd /opt/soma-ops-backup
docker compose -f deploy/docker-compose.backup.yml --profile backup run --rm backup \
  node dist/scripts/postgres-backup.js --action check --output /var/backups/soma --max-age-hours 36

archive=$(docker compose -f deploy/docker-compose.backup.yml --profile backup run --rm --entrypoint sh backup \
  -lc "ls -1t /var/backups/soma/*.soma-pgbackup | head -n 1")

docker compose -f deploy/docker-compose.backup.yml --profile backup run --rm --entrypoint node backup \
  dist/scripts/postgres-backup.js --action restore-verify \
  --archive "/var/backups/soma/$(basename "$archive")" \
  --passphrase-file /run/secrets/soma-backup-passphrase
```

The check proves backup freshness and artifact presence. The restore verification creates and removes an isolated temporary database on the same PostgreSQL server. Off-host recovery and point-in-time recovery are separate controls: see `pitr/README.md` and keep your own deployment evidence.

## Current production boundary

Resource signing keys are mounted read-only from `/etc/soma` into `/run/secrets`. Keep `/etc/soma` at mode `700`, but the mounted files must be readable by the container's gid 1000: use `0640 root:1000` for `/etc/soma/soma-skills-prod-2.pem` and `/etc/soma/soma-backup-passphrase`. Do **not** use `0600 root:root`; the non-root Ops container reads the mounted key through the `*_PRIVATE_KEY_FILE` variables and will fail with `EACCES`. Verify before restarting:

```bash
stat -c '%u:%g %a %n' /etc/soma/soma-skills-prod-2.pem /etc/soma/soma-backup-passphrase
# expected: 0:1000 640 for both files
```

- The four-hour backup timer has been deployed in production and produces an encrypted backup with a successful same-host restore verification. The local backup volume and Singapore copy retain 168 sets (28 days). COS retention is enforced by a 28-day lifecycle rule on `soma-ops/` in the primary bucket.
- The `soma-ops-backup.service` unit mirrors the encrypted archive, manifest and checksum after a successful local backup and freshness check. The primary offsite target is the private Tencent Cloud COS bucket `soma-backup-restin-20261110-1259596337` under the `soma-ops/` prefix; the previous bucket `soma-backup-restin-20261109-1401416286` is retained as a historical copy. COS access uses the dedicated `soma-backup-cos` sub-account, scoped by a bucket policy that allows object read/write/list but explicitly denies delete, lifecycle, ACL and bucket-policy management. `soma-ops/` expires after 28 days. Credentials live outside the repository and the Shanghai rclone config `/etc/soma/rclone-cos.conf` must remain `0600 root:root`.
- The COS copy is mandatory: a COS copy or checksum verification failure fails the offsite step even if the optional Singapore copy succeeds. The Singapore rsync target is a secondary copy and may be left empty; do not delete existing Singapore backup objects during retirement.
- On Singapore, the application host still uses append-only rsync through `rrsync -wo -no-del`; it cannot overwrite or delete an existing off-host backup.
- COS lifecycle is configured on the primary bucket: prefix `soma-ops/`, expiration after 28 days (`soma-ops-28d-expiration`). The backup CAM user still cannot delete objects or read lifecycle (`DeleteObject` and `GetBucketLifecycle` return 403); that is intentional.
- Bucket-owner remediation: keep the 28-day rule on the primary bucket and do not grant the backup CAM user delete permission. Probe objects under `soma-ops/verification/` expire with the same prefix.
- Off-host retention is owned by the off-host host, not by the application host. Install `soma-ops-offsite-retention.sh`, `.service` and `.timer` there and retain 168 four-hour sets (28 days).
- Point-in-time recovery is provided by the separate `pitr/` deployment, not by the four-hour `pg_dump` timer. Production runs `pg_receivewal` against physical slot `soma_pitr_wal`, archives encrypted WAL every five minutes, forces a segment switch every fifteen minutes, and refreshes an encrypted base backup daily. The design RPO is fifteen minutes; the COS lifecycle keeps the recovery window at approximately 28 days. `archive_mode=off` is intentional because the chain does not use `archive_command`.
- The Ops service now ships an external alert sender with two independent-route validation, provider-native WeCom/Feishu/DingTalk/Slack payloads and recovery notifications. It is not active until both `OPS_ALERT_*_WEBHOOK_URL` values are injected and the new image is deployed.
- The 2026-11-09 COS drill downloaded the encrypted archive from COS, matched its SHA-256, decrypted it, and restored it in a `--network none` disposable PostgreSQL 16 container: 46 tables, 38 migrations, 19 users. Temporary database, container, network and decrypted dump were removed. Evidence: `.artifacts/ga/cos-offsite-20261109/evidence.json`.
- The 2026-11-10 18:33 CST post-cutover drill read back `soma_ops-2026-11-10T10-15-26-172Z-d1874094.soma-pgbackup` from the new primary bucket, matched its SHA-256, and restored it in an isolated Singapore `--network none` PostgreSQL 16 container: 46 tables, 38 migrations, 19 users, latest migration `038_lock_share_reward_budget.sql`; production health stayed `healthy` before and after. The official evidence verifier accepted the result. Evidence: `.artifacts/ops-audit-20261110/soma-offsite-restore-drill-new-bucket-20261110.json`.
- The PITR isolated restore drill and two-route alert firing/recovery test passed on 2026-11-10. A full live-service failover drill, including replacement of the Shanghai host and application, remains incomplete.
