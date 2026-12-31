## Soma 4.0.0

Soma 4.0 hardens the account lifecycle and the rewards that depend on it. Phone identity now
bounds trial and invite grants, account deletion finishes on a schedule, and the account,
announcement, and skill-install surfaces report their real state instead of guessing.

### Account lifecycle

- Due account deletions are finalized by an in-process sweep every five minutes; failures stay visible in logs and are retried without blocking other accounts.
- Finalizing a deletion clears request IP and user-agent metadata, removes growth events, and deactivates live invite codes owned by the deleted account.
- Banned, deleted, and deletion-pending accounts can no longer claim campaign, daily-sign, invite, or redemption rewards.
- Invoice requests are retained for tax, accounting, and dispute handling, and the retention policy records that purpose explicitly.

### Trial and rewards

- The new-user trial is 2,000 points for 3 days on `deepseek-flash`.
- One verified phone can receive at most one trial grant and at most one invite redemption; the database enforces both even under concurrent signups.
- Invite codes stop working when the inviter is no longer active, and a re-registered phone cannot redeem the same invite again.
- Refunds cap the trial bucket to the remaining balance so a later expiry cannot erase points purchased after the refund.

### Account and support

- Trial reminders distinguish active, used-up, and expired states.
- The account menu shows when announcements fail to load and offers a retry; top-up is only offered when packages are available.
- The Account Center shows full order, refund, invoice, usage, ledger, and entitlement history, with pending refund and invoice status surfaced directly.
- Editing an announcement clears its dismissals so corrected or urgent notices are visible again.

### Skills

- Package installs warn when some declared Skills cannot be resolved in this build, install only the available ones, and keep the progress dialog open until the install finishes.
- Skill counts now exclude catalog entries the installer cannot actually resolve.

### Security and operations

- Public URL validation rejects CGNAT, benchmark, documentation, multicast, and reserved ranges in addition to loopback and private networks.
- The nginx body-limit script rewrites inline-commented directives and verifies every location after writing.
- CI integrity now handles large repository snapshots and registers the new module owners.

### Upgrade

- This internal build is unsigned. Download it only from the official Soma site and verify its
  SHA-256 before installing.
- Existing 3.0 projects, sessions, Expert packages, and account data remain compatible with 4.0.
