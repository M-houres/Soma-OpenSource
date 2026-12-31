# Open-Science — Agent Notes

## i18n — translating new user-visible strings

The renderer ships two interface languages: **English** and **zh-Hans** (Simplified Chinese).
English is the source language and has no catalog. Every user-visible string added to the renderer
must have a corresponding Simplified Chinese entry in the `renderer` namespace unless the same
meaning is intentionally shared with Electron main through the `common` namespace:

```
src/shared/i18n/locales/zh-Hans.json
```

Each locale file has exactly three top-level namespace objects: `common`, `native`, and `renderer`.
`common` is loaded by main and renderer, `native` only by main, and `renderer` only by the React
adapter. Put a key in `common` only when its UI meaning and reviewed translation are the same in both
processes; an identical English key is not enough.

The guard suite in `src/renderer/src/i18n/resources.test.ts` runs on every `npm test` and **will
fail the PR** if any of the following are violated.

### Key format

Keys are the **English source text verbatim** — there is no English catalog. `keySeparator` and
`nsSeparator` are both disabled, so dots and colons in copy are literal characters.

```tsx
// ✓ correct
t('Data folder not found')

// ✗ wrong — semantic path, not copy
t('workspace.dataRoot.missing')
```

### How to wrap strings

| Surface                                                             | How to translate                                                                       |
| ------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| JSX text node                                                       | `{t('Copy here')}`                                                                     |
| JSX attribute visible to users (`aria-label`, `placeholder`, `alt`) | `aria-label={t('Close dialog')}`                                                       |
| Sentence with an embedded link or element                           | `<Trans i18nKey="See <docs>the guide</docs>" components={{ docs: <a href="…" /> }} />` |
| Interpolated value                                                  | `t('{{count}} files', { count: n })`                                                   |

For `Trans`, **never use an HTML void-element name** (`link`, `br`, `img`, `input`, …) as a
placeholder tag — the HTML parser self-closes it and the wrapped label falls outside the anchor.
Use a descriptive name like `<docsLink>`, `<guideAnchor>`.

### Catalog entry format

Add one key to the appropriate namespace in each locale file. The key is the exact English string
(or the base English string with an i18next suffix appended). Entries are plain JSON strings and
remain flat inside each namespace; the three namespace objects are the only nesting.

```jsonc
// zh-Hans.json
{
  "common": {},
  "native": {},
  "renderer": {
    "Data folder not found": "未找到数据文件夹"
  }
}
```

Each catalog must be updated independently. **Every translated locale falls back directly to
English**, so a missing key renders in English instead of borrowing another translated locale.

### Plurals

Simplified Chinese has one plural category. Use the `_other` suffix only — never `_one`, `_few`,
`_many`, or other CLDR categories. English is source text and needs no catalog entry; the singular
is passed as `defaultValue_one` at the call site.

```tsx
// Call site — English needs no catalog entry
t('{{count}} files', { count: n, defaultValue_one: '{{count}} file' })

// Catalog entry
"{{count}} files_other": "{{count}} 个文件"
```

### Context suffixes

Use `_verb` when the same English word is used as both a noun and a verb and Simplified Chinese
needs different copy (example: "Archive" → 压缩包 as noun, 归档 as verb). Add the context at the call
site: `t('Archive', { context: 'verb' })`. Both the bare key and the `_verb` key need catalog entries
when both meanings are used. The guard currently permits context suffixes `ago`, `duration`, `files`,
`inUse`, `language`, `runtime`, `specialists`, `step`, `theme`, `verb`, and `window`; new contexts
must be added to the guard deliberately, with their call sites and translations.

### Interpolation placeholders

Every `{{varName}}` marker in the English key must appear unchanged in the translation. The guard
will fail on any mismatch. Reorder, but do not drop or rename them.

### Simplified Chinese copy rules

Soma registers only `zh-Hans`. Traditional-script hosts resolve to `zh-Hans`; every other unsupported
language resolves to English. Do not add a separate Traditional Chinese catalog or copy Traditional
characters into `zh-Hans.json`.

- Use Simplified-only characters and full-width punctuation (`，。：；？`) in Chinese prose.
- Use one half-width space between Chinese and Latin script (`使用 Claude 模型`), and no space
  between a number and a Chinese unit that reads as one word (`5 分钟`, not `5分钟`).
- Use second person 你, never 您. Do not pad imperatives with 请.
- Short labels (buttons, table headers, menu items) take no trailing period. Full sentences do.
- No exclamation points.
- Keep code, paths, commands, protocol identifiers, and exact product names unchanged.

### Glossary (mandatory)

| Term                 | zh-Hans      | Note                                              |
| -------------------- | ------------ | ------------------------------------------------- |
| Skill / Skills       | **技能**     | Translate user-visible prose                      |
| Agent / Agents       | **智能体**   | Translate user-visible prose                      |
| Notebook             | **Notebook** | Keep as-is                                        |
| token (model usage)  | **词元**     | Model input, output, context, and usage counts    |
| token (credential)   | **令牌**     | Authentication and personal access credentials    |
| Specialist           | **专家**     | Generic role; translate                           |
| Marketplace          | **市场**     | Generic surface; retain third-party product names |
| Connector            | **连接器**   | Generic noun; retain exact directory names        |
| Main Agent           | **主智能体** | Translate as a complete compound                  |
| Main model           | **主模型**   | Settings main-model label; not a Main Agent role  |
| Subagent / Subagents | **子智能体** | Translate as a complete compound                  |
| Shell                | **命令行**   | User-facing label; `Notebook` remains English     |

Keep `Soma`, `Claude`, `Codex`, `opencode`, `Notebook`, `MCP`, `ACP`, `API`, `CLI`, `SSH`, `GitHub`,
`Python`, `Jupyter`, and model names in English. Keep file names, extensions, commands, paths,
protocol identifiers, and code spans unchanged, including `SKILL.md`, `.skill`, `skill://`, `skills/`,
`.agents/skills`, `AGENTS.md`, `ssh-agent`, and `setup-token`.

### Verifying your translations

Run the guard suite from the repo root before committing:

```bash
npx vitest run src/renderer/src/i18n/resources.test.ts
```

The suite checks: no empty strings, placeholder parity, correct plural categories, no void-element
Trans tags, no orphaned catalog keys, no missing translations for every `t()` call site, and no
bare JSX text nodes left unwrapped.

## Reusable error surfaces

### ErrorNotice (`src/renderer/src/components/error-notice.tsx`)

The generic error facade delegates to `Notice`. The flask brand mark appears only with
`fullPage`; ordinary notices stay in their owning region. Optional presentation props include
`fullPage`, `inline`, `role`, `level`, `content`, `children`, `diagnosticsLabel`, and `dismissButton`.
Levels are `info`, `success`, `warning`, and `error`; an explicit level overrides the legacy tone.
Other sections render only when provided:

- `icon` + `tone` — `teal` (update the app), `amber` (transient / retryable), `red` (data or
  installation integrity). Tones resolve to the `status-info` / `status-warning` /
  `status-failure` token families registered in `main.css` and documented in `docs/design.md` —
  do not reintroduce inline `oklch()`/hex values.
- `title`, `description`, `errorCode`
- `help` — `{ whyLabel, why, howLabel, how }`
- `issueLink` — `{ label, tooltip, onClick }`
- `secondaryButton` / `primaryButton` — `{ label, onClick, disabled?, loading? }`; `loading` shows
  a spinner and disables the button.

All copy arrives as final display strings — the **caller** translates with `t()`; the component
holds no user-visible copy of its own. Consumers include `DatabaseStartupGate`, Settings, previews, and conversation recovery. New error surfaces
should compose `ErrorNotice` instead of rolling their own layout.

### Startup issue draft helpers (`src/renderer/src/lib/startup-issue.ts`)

- `buildStartupIssueUrl(error, diagnostics?)` — GitHub `issues/new` URL with a prefilled title and body
  (What happened / Environment / Steps to reproduce / Error stack). Oversized stacks are trimmed
  by binary search against the real percent-encoded URL length (~7800-char budget).
- `StartupIssueDialog` owns the editable diagnostics preview and exact-payload consent. Keep the
  external GitHub link disabled until the user has reviewed the current URL; editing diagnostics
  invalidates prior consent.

## Shared context menus

Integrate new renderer context menus through `src/renderer/src/components/action-menu/`; do not
build a surface-specific Radix menu. Define actions in a capability catalog, order them in recipes,
keep effects in owner-provided bindings, mount one `ActionMenuProvider`, and register each region
with `ActionMenuTarget`. Use a stable resource identity for `identityKey`; the provider owns menu
snapshots, pending-action deduplication, dismissal, error handling, and focus restoration.

Preview integrations extend
`src/renderer/src/pages/workspace/preview-actions/preview-action-model.ts` and use
`PreviewActionMenuAdapterProvider`. Iframe previews register through
`useRegisterPreviewContextMenuFrame`; retain the main-process protocol/frame/editability checks,
stale-frame rejection, and `[data-preview-context-menu-passthrough]` behavior. Electron supplies
child-frame coordinates in the root viewport: normalize DIP `x`/`y` by zoom exactly once in the main
bridge, then anchor with the resulting renderer CSS pixels. Keep the original `frame` reference,
add no iframe offset or coordinate heuristic, and keep the pointer menu portal under `document.body`.

Cover catalog/recipe/binding resolution and target lifecycle with unit tests. For iframe changes,
also use a real Playwright right-click at non-100% Electron zoom and verify passthrough; a synthetic
`webContents.emit()` event is not sufficient as the only regression test.

## Known patterns

### Radix Tooltip + DropdownMenu/Dialog trigger: tooltip reopens after the menu closes

Radix `Tooltip.Trigger` opens the tooltip on **focus** as well as hover (intentional, for keyboard
users), and `DropdownMenu`/`Dialog` return focus to their trigger on close. Result: dismiss the menu
by clicking elsewhere → programmatic focus lands back on the trigger → the tooltip reopens even
though the pointer is elsewhere (upstream: radix-ui/primitives#2248; no React-side prop exists —
`ignoreNonKeyboardFocus` was only merged into Radix Vue).

**Fix (adopted here):** guard `TooltipTrigger`'s `onFocus` with a `:focus-visible` check.
Keyboard Tab can still expose hints. This guard is a mitigation, not a universal modality proof:
Chromium can retain `:focus-visible` during pointer-origin modal focus restoration, so that case
needs a real-browser regression and input-modality handling. Radix's composed event handlers skip the internal open logic when the event is
default-prevented.

```tsx
<TooltipTrigger
  asChild
  onFocus={(event) => {
    if (!event.currentTarget.matches(':focus-visible')) event.preventDefault()
  }}
>
```

Apply this to any `Tooltip` + `DropdownMenuTrigger` (or `DialogTrigger`) combo. Avoid the
alternatives: `onCloseAutoFocus={(e) => e.preventDefault()}` breaks focus return for keyboard/screen
reader users, and fully controlled `open` state is more code for the same behavior. Reference
implementation: `ConversationPanel.tsx` (composer "+" and split-send triggers, commit `b363657fd`, PR #798).

## Production operations

Production-specific operations documentation, deployment credentials, and internally managed
infrastructure are intentionally not part of the open-source workspace. For self-hosting guidance,
see `docs/open-source/SELF_HOSTING.md`.
