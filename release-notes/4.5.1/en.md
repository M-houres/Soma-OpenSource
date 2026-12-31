## Soma 4.5.1

Soma 4.5.1 removes duplicate Skill entries and inconsistent install states from the catalog,
search, recommendations, and Specialist dependencies. Update checks now always read the current
release manifest. This release also includes the 4.5.0 36-group research catalog and workspace
changes.

### Skills and Specialists

- Legacy and `imported-` copies of the same Skill now collapse into one entry, so group counts,
  search results, and recommendations no longer double-count them.
- Skill cards, group cards, the composer picker, and the Specialist capability panel consistently
  show **Install**, **Installing…**, and **Installed**; installed items no longer offer a second
  install action.
- Installation now prefers the cloud marketplace: a reachable catalog that lacks an entry reports
  that clearly instead of silently falling back to an archived package.
- On-demand Specialist dependencies install only the version the marketplace currently offers;
  withdrawn or unavailable Skills are not installed around the marketplace.
- Skill mentions, Specialist dependencies, and historical Skill identifiers in older sessions keep
  working.

### Updates

- Update checks and release-note requests carry a one-time cache key, so a stable channel marked as
  immutable at the edge can no longer pin old release notes.
- The Windows boot-identity read now tolerates slower machines, so supervised installs and recovery
  are not misreported as failed.

### Included from 4.5.0

- The research catalog presents 1,060 Skills across 5 boards and 36 research groups; the cloud
  catalog now offers 1,035 on-demand Skills.
- Research databases open with **Research connectors** first, and the composer **+** menu can add a
  remote SSH host directly.
- Permission mode is a standalone **Permission** control beside Specialist, and project rows no
  longer repeat Files, Library, and Compute shortcuts.

### Quality and upgrade

- Skill, routing, recommendation, Specialist dependency, resource, and website catalogs were
  regenerated and verified together.
- Projects, conversations, Expert packages, and account data from 4.0.x and 4.5.0 remain usable.
  This release adds no desktop database migration.
- This internal build is unsigned. Download it only from the Soma website and verify SHA-256 before
  installing.
