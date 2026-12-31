# Soma PITR operations

This directory defines the production PostgreSQL point-in-time recovery chain. It is intentionally
separate from the four-hour `pg_dump` backup: `pg_dump` restores a whole database as of one export,
while PITR restores a base backup and replays WAL to a bounded recovery target.

## Runtime contract

- Base backup: `pg_basebackup` in tar format, encrypted before upload with `gpg` symmetric AES-256.
- WAL: `pg_receivewal` streams through physical replication slot `soma_pitr_wal`.
- WAL upload: completed 16 MiB segments are gzip-compressed, encrypted, checksummed and uploaded to
  `cos:soma-backup-restin-20261110-1259596337/soma-ops/pitr/wal/`.
- Base backup upload: `cos:soma-backup-restin-20261110-1259596337/soma-ops/pitr/basebackup/<UTC>/`.
- RPO target: fifteen minutes through scheduled `pg_switch_wal()`; a healthy receiver plus uploader
  should normally be five minutes or better behind on completed segments.
- Slot disk guard: `max_slot_wal_keep_size=2GB`. If the receiver is down long enough to exhaust that
  budget, PostgreSQL invalidates the slot instead of filling the data disk.
- Encryption key: the existing production `/etc/soma/soma-backup-passphrase`; it is never copied into
  this repository or into COS metadata.

## Commands

```bash
/usr/local/sbin/soma-pitr setup          # one-time/idempotent production bootstrap
/usr/local/sbin/soma-pitr archive        # upload all completed WAL files not yet uploaded
/usr/local/sbin/soma-pitr basebackup     # create, encrypt and upload a fresh base backup
/usr/local/sbin/soma-pitr switch         # close the current WAL segment and archive
/usr/local/sbin/soma-pitr monitor        # write status and alert on degradation
/usr/local/sbin/soma-pitr restore-drill  # perform and clean up an isolated PITR drill
/usr/local/sbin/soma-pitr status         # print the current status JSON
```

## Timers

| Unit | Schedule | Purpose |
| --- | --- | --- |
| `soma-pitr-archive.timer` | every 5 minutes | Upload newly completed WAL segments |
| `soma-pitr-switch.timer` | every 15 minutes at `:01/:16/:31/:46` | Bound RPO on an idle database |
| `soma-pitr-basebackup.timer` | daily at 03:37 with delay | Refresh the base backup |
| `soma-pitr-monitor.timer` | every 5 minutes at `:02/:07/...` | Check receiver, slot lag, upload age, base backup age, disk and HBA; alert through both production routes |

The alert payload uses the same generic JSON contract and the same two private routes as the Ops
service. URLs are read from `/etc/soma/soma-ops-next.env` at runtime and are never logged. The monitor
alerts after one failed check, repeats every 30 minutes while degraded, and sends `recovered` after
the chain returns to contract.

## Restore drill

`soma-pitr-restore-drill` performs a real PITR test without exposing the production database:

1. Creates an empty temporary database `soma_pitr_drill` in production.
2. Takes a fresh base backup that predates the marker row.
3. Inserts one marker row, closes and archives the WAL segment containing it.
4. Downloads the base backup and only the encrypted WAL range from `startWalSegment` through the
   target segment; timeline `.history` files are retained. This keeps drill time bounded as the
   archive grows.
5. Restores into an isolated `postgres:16-alpine` container with `--network none`.
6. Recovers with `recovery_target_time`, promotes, and verifies the marker plus production table,
   migration and user counts.
7. Removes the isolated container, temporary database and plaintext restore directory, verifies the
   production replication slot is active and `/readyz` is `200`, then writes and uploads evidence.

The drill is deliberately manual. It creates a temporary database and forces a WAL switch, so run it
in a maintenance window or when the product is quiet. Do not declare PITR complete until a drill
evidence file exists under `/var/lib/soma-pitr/evidence/` and in COS under `soma-ops/pitr/evidence/`.

## Failure behavior

- Receiver stopped: the slot retains WAL up to 2GB; monitor alerts; no manual WAL switches are forced.
- WAL upload failure: local completed WAL is retained and retried; monitor alerts when upload age
  exceeds 45 minutes.
- Slot invalidated: monitor reports `wal_status_lost`/inactive and alerts. A new base backup is then
  mandatory before PITR can be considered healthy again.
- Base backup failure: the existing base backup and WAL remain untouched; monitor alerts when the
  latest base backup is older than 48 hours.
- The four-hour `pg_dump` backup remains independent and must not be disabled by this chain.

## Security

- `/etc/soma/pitr/pgpass` contains only the replication password, is `0600`, and is owned by the
  PostgreSQL container UID/GID so the receiver and base-backup containers can read it.
- `/etc/soma/pitr` is `0700 root:root`; the WAL directory is `0700` and owned by the PostgreSQL
  container UID/GID.
- COS receives only encrypted objects and non-secret metadata/checksums.
- The replication role is `LOGIN REPLICATION` only; it is not a superuser.
- `pg_hba.conf` permits only `soma_pitr` replication from the `soma-ops_default` Docker subnet.
