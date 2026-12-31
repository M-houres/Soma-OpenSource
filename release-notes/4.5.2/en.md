## Soma 4.5.2

Soma 4.5.2 fixes a runtime projection failure caused by brand sanitization rewriting cloud Skill identifiers when a research task was sent.

### Fixes

- Skill projection sanitization no longer rewrites frontmatter identity fields (`name`, `id`, `slug`). Cloud Skills whose identifiers start with `codar-` (for example "Metabolite-mediated cell communication") now keep the projected directory name equal to the `name` in `SKILL.md`, so they no longer trigger `Claude Skill projection entry must use its canonical frontmatter name` and block sending.
- Legacy branding in Skill bodies and descriptions is still rewritten to Soma; identifiers, paths, and credential variables are preserved.
- Added a projection regression test: the projected directory name must equal the frontmatter `name`.

### Upgrade

- Install over the existing version. This release adds no desktop database migrations.
- This internal build is unsigned. Download it only from the Soma website and verify the SHA-256 before installing.
