# License scope

Soma is released under the Apache License 2.0. This document explains which parts of the
distribution are covered by that license and which parts keep their original terms.

## Project code

The desktop application, packages, CLI, website source, self-hostable `services/soma-ops`
service, build scripts, and project documentation are licensed under Apache-2.0. The root
[`LICENSE`](../../LICENSE) is the authoritative copy. Each workspace package under `packages/`
also carries an Apache-2.0 `LICENSE` file.

## Soma-owned Skills

The 2026-12-31 open-source decision relicenses 346 Soma-owned Skills to Apache-2.0:

- **344 Soma-Proprietary Skills** previously imported from the CoDAR catalog. Before the
  open-source release, the private provenance audit recorded each of them with
  `license_source` = `owner-declaration-2026-11-17` or
  `inherited-license-metadata-2026-11-29`, `license_clearance` = `owned`, and
  `commercial_status` = `allowed`. Every package identifies `skill-author: Soma` and
  `rights-basis: soma-owned-or-authorized`. The public open-source license decision is recorded
  row-by-row, including the evidence reference, in
  [`skill-license-decisions-20261231.csv`](skill-license-decisions-20261231.csv).
- **Two first-party bundled Skills**, `skill-creator` and `self-awareness`. They are inherited
  from the Soma / AIPOCH Open-Science bundle under the project's Apache-2.0 license, have no
  third-party author or separate license file, and previously carried `NOASSERTION` only because
  the bundled directory had no local license file.

The historical ledger remains a private audit record and is not rewritten by the decision. The CSV
decision manifest above is the current open-source license resolution. The generated catalog,
package `SKILL.md` files, package `SOMA_IMPORT.json` files, website skill catalog, and download
packages were regenerated from that decision.

## Third-party Skills

Six Skills are third-party or depend on separately licensed terms. They are **not** covered by
the project-level Apache-2.0 relicense decision. The inventory labels used by the app are
practice categories; the Skill's own frontmatter and package files describe the actual terms.

| Skill | Package | Declared terms | Note |
| --- | --- | --- | --- |
| `bioservices` | `resources/skills/bioservices` | GPLv3 | Skill author: K-Dense Inc. |
| `cobrapy` | `resources/skills/cobrapy` | GPL-2.0 | Skill author: K-Dense Inc. |
| `etetoolkit` | `resources/skills/etetoolkit` | GPL-3.0-or-later | Skill author: K-Dense Inc. |
| `pathml` | `resources/skills/pathml` | MIT Skill; PathML runtime dependency GPL-2.0 | Inventory keeps the conservative `conditional-copyleft` label. |
| `imaging-data-commons` | `resources/skills/imaging-data-commons` | MIT Skill; IDC data has mixed licenses, mostly CC-BY and some CC-NC | Inventory label: `conditional-data-terms`. |
| `alphagenome` | `resources/skills/alphagenome` | MIT Skill; hosted AlphaGenome API has non-commercial terms | Inventory label: `conditional-noncommercial`. |

The remaining Skills use MIT, Apache-2.0, BSD, CC-BY-4.0, PSF, or Biopython licenses and retain
their original attribution. The full dependency and Skill notice summary is in
[`THIRD_PARTY_NOTICES.md`](../../THIRD_PARTY_NOTICES.md).

## What the Apache-2.0 license does not cover

- The Soma name, logo, product icons, and other brand identifiers.
- Third-party npm dependencies, citation styles, fonts, icons, tree-sitter grammars, and other
  bundled third-party works, which remain under their own licenses.
- Third-party Skill content and external tools, data, APIs, or services referenced by a Skill.
- User data, user-uploaded files, credentials, signing keys, and production configuration.

## How to verify the license metadata

From the repository root:

```bash
node scripts/opensource/relicense-soma-owned-skills.mjs --check
node scripts/opensource/generate-third-party-notices.mjs --check
```

The first command verifies the 346-Skill Apache-2.0 decision against the catalog and package
metadata. The second verifies that `THIRD_PARTY_NOTICES.md` matches the lockfile, Skill catalog,
and bundled license files.
