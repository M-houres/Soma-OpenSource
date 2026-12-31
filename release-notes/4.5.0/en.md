## Soma 4.5.0

Soma 4.5.0 consolidates the research catalog into a clearer 36-group taxonomy and makes Skill
installation state visible before users act. It also simplifies the workspace controls and adds
direct setup for remote SSH compute.

### Research catalog and Skills

- The catalog now presents 1,060 Skills across 36 research groups under five boards, with cloud and
  local Skills using the same names, icons, and navigation.
- Skill cards and group cards show **Install**, **Installing…**, and **Installed** explicitly; an
  installed item no longer offers a second install action.
- Research databases open with the **Research connectors** group first so access can be configured
  before browsing individual data sources.

### Workspace

- The composer **+** menu now includes **Add remote SSH host**, which opens the new Compute Host
  form directly.
- Permission mode is a standalone **Permission** control beside Specialist instead of being nested
  inside Agent controls.
- Project rows no longer repeat Files, Library, and Compute shortcuts; those destinations remain in
  the project action menu.
- Conversation-header actions now share the same button size, icon size, and stroke weight for
  consistent horizontal alignment.
- **Your files** and allowed-folder actions now stay disabled when the draft is read-only or the
  local file bridge is unavailable.

### Quality and upgrade

- Generated Skill, routing, recommendation, Specialist dependency, resource, and website catalogs
  were rebuilt and verified together.
- German, French, and Russian startup-recovery copy was corrected to satisfy the product glossary
  and punctuation checks.
- Projects, conversations, Expert packages, and account data from 4.0.x remain usable. This release
  adds no desktop database migration.
- This internal build is unsigned. Download it only from the Soma website and verify SHA-256 before
  installing.
