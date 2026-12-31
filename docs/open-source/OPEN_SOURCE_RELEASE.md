# Open-source release notes

## Scope of this release

This branch is the open-source release candidate for Soma. It keeps the desktop application,
packages, CLI, website source, self-hostable `services/soma-ops` service, and the open Skill
inventory. It does not include Soma's private production infrastructure or internal records.

## License work completed

- The project code remains Apache-2.0.
- 346 Soma-owned Skills were relicensed to Apache-2.0 from the ownership declaration recorded
  during the 2026-11-17 audit. The decision is recorded per Skill in
  [`skill-license-decisions-20261231.csv`](skill-license-decisions-20261231.csv).
- The six third-party or conditional Skills remain under their own terms and are listed in
  [`LICENSE_SCOPE.md`](LICENSE_SCOPE.md) and `THIRD_PARTY_NOTICES.md`.
- `NOTICE`, `THIRD_PARTY_NOTICES.md`, and the installer extra-resource entries now ship with the
  project.
- The website Skill catalog, detail pages, and downloadable packages were regenerated from the
  new metadata. Package downloads now carry a content hash in their manifest so a same-size
  license-only change cannot reuse a stale archive.

## Sensitive-data work completed

- Production operations runbooks, internal release evidence, private audit CSVs, quarantined
  Skills, local Windows paths, and the production site-settings payload are excluded from the
  public source snapshot.
- `services/soma-ops/config/site-settings.production.json` is now a self-hosting template with
  placeholder organization and contact details and paid sales disabled.
- The `soma-ops` test fixtures that previously contained real contact and organization data now
  use synthetic values.
- The `AGENTS.md` production-operations section is replaced with a pointer to self-hosting
  documentation.

## Public snapshot

Build a clean source tree and tarball outside the repository:

```bash
node scripts/opensource/build-public-snapshot.mjs \
  --output /path/to/soma-open-source-20261231
tar -czf soma-open-source-20261231.tar.gz -C /path/to soma-open-source-20261231
```

The snapshot builder uses the tracked and untracked non-ignored working tree, excludes internal
paths, scans the included files for private production markers and unreviewed credential patterns,
and writes `PUBLIC_SNAPSHOT_MANIFEST.json` and `SHA256SUMS.txt`. See the script header for the
exact exclusion list.

## Verification

Run these from the repository root:

```bash
node scripts/opensource/relicense-soma-owned-skills.mjs --check
node scripts/opensource/align-cloud-skill-license-metadata.mjs --check
node scripts/opensource/generate-third-party-notices.mjs --check
node scripts/opensource/build-public-snapshot.mjs --check
node website/scripts/build-site.mjs
node website/scripts/verify-catalog-truth.mjs
node node_modules/typescript-native/bin/tsc --noEmit -p tsconfig.web.json --composite false
node node_modules/typescript-native/bin/tsc --noEmit -p tsconfig.node.json --composite false
```

The release candidate was also verified with the workspace renderer tests for the model picker,
the `soma-ops` site-settings unit tests, and the installer license-packaging test.

## Known boundaries

- Optional Soma-hosted cloud features (for example the hosted Skill marketplace, case store,
  connector catalog, and application updates) still point at Soma's hosted endpoints by default
  in the application code. They are not required for a BYO-API research workflow. A deployment
  that needs those features should point them at its own services or keep them disabled.
- Some release scripts are Soma-specific and need Soma's private signing or provenance inputs.
  The open-source source tree includes the buildable application, not those credentials.
- Public website legal and support contact information for the Soma-operated site remains part
  of the website source because the live site publishes it for legal and support purposes.
  A self-hosted deployment should replace those values.
