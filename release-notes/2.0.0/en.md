## Soma 2.0.0

Soma 2.0 makes the Skill, Expert, and data-source catalogs one coherent product surface. The release replaces the remaining split-brand catalog presentation, makes Expert capabilities independently selectable, and makes package data-source grants durable across export, install, overwrite, deletion, and crash recovery.

### Skill catalog

- The canonical catalog now contains 1,052 Skills. Four runtime-internal tools are excluded from ordinary browsing, leaving 1,048 user-selectable Skills.
- The local library contains 578 Skills: 25 preinstalled (21 visible in the core group and 4 runtime-internal) plus 553 available on demand.
- The Soma cloud catalog contains 474 additional Skills. Together with the 553 local on-demand Skills, 1,027 Skills are installable.
- The catalog is organized into 44 research groups and six top-level categories.
- Skill names, descriptions, grouping, and presentation now use one Soma vocabulary. Legacy `codar-*` identifiers remain only for compatibility.

### Experts

- Experts can select Skills, data sources, and Connectors from separate tabs. Selecting a data source with an available Connector also adds that Connector to the Expert's allowlist.
- A missing optional Skill no longer blocks an Expert from starting. The Expert is blocked only when none of its selected Skills can be resolved, and it never falls back to the Main Agent's full Skill set.
- Data-source selection records where an Expert may look; it is not a credential, subscription, data-use agreement, or proof that automatic retrieval is available. Sources that require a website, application, login, or subscription remain manual workflows.
- Expert identity prompts now include the selected data-source names, IDs, access states, and readiness, with explicit instructions not to claim unverified access.

### Expert packages

- Exported Expert packages can carry data-source grants in a separate `specialist-resource-access.json` sidecar. The main `specialist.json` contract remains unchanged.
- Import validates that the sidecar authorizes only the package's own Expert ID. Unknown data sources are retained with a warning so they can become usable on a later catalog.
- Export, install, overwrite, deletion, and recovery update the Expert document and its data-source grants as one transaction. A failed package publication rolls both back.
- Older packages without a sidecar remain importable. Overwriting with such a package clears stale data-source grants instead of silently inheriting them.
- Soma 1.8 clients ignore the optional sidecar and can still import the same archive, but they do not inherit the data-source grants.

### Catalog delivery

- The signed resource catalog now uses schema version 2 with `minHostVersion` 2.0.0. It adds Skill presentation records and per-source access records without making older signed 1.x catalogs unreadable by the new host.
- The Skill library, Expert editor, and research data picker now consume those signed records for Skill names, descriptions, grouping, data-source access state, readiness, official URL, license, authentication method, and capability lists. Operators can correct this presentation and access metadata through a signed catalog update without shipping a new client build.
- Presentation overrides never change a Skill's ID, installation identity, or runtime routing. The hosted catalog may correct metadata for sources already present in the locally audited catalog; it cannot add an unaudited source to it.
- Existing 1.8 Expert data, settings, and projects remain compatible with 2.0.

### Reliability

- Package recovery journals now include pre- and post-commit data-source snapshots and digests, so a restart cannot leave an Expert installed with orphaned or half-applied grants.
- Concurrent Expert edits made while package preparation is paused are preserved when the package transaction fails.
- The website and release metadata now report canonical, user-selectable, local-library, cloud, installable, preinstalled, and runtime-internal counts independently instead of deriving overlapping totals.

### Upgrade

- This internal build is unsigned. Download it only from the official Soma site and verify its SHA-256 before installing.
- Data sources shown as available are not necessarily automatically connected. Check each source's access state and the Expert's Connector authorization before relying on a retrieval workflow.
