# Localization Glossary

Soma ships two interface languages: English and Simplified Chinese (`zh-Hans`). English is the
source language and has no catalog: the key is the English text itself. `zh-Hans.json` is the only
catalog loaded at runtime. Traditional-script hosts resolve to `zh-Hans`; every other unsupported
language resolves to English.

## Key conventions

Catalog keys are flat inside the `common`, `native`, and `renderer` namespace objects.
`keySeparator` and `nsSeparator` are disabled, so periods and colons inside an English sentence stay
part of the key.

- **Editing English copy changes the key.** Rename the matching `zh-Hans` entry in the same change,
  or the translation is stranded and the UI falls back to English.
- **Plurals**: Simplified Chinese has one plural category, so counted entries use `_other` only.
  The English singular is passed as `defaultValue_one` at the call site.
  `t('{{count}} files', { count, defaultValue_one: '{{count}} file' })`.
- **Context** disambiguates two meanings that share one English string:
  `t('Archive', { context: 'verb' })` keys `Archive_verb`. Both the bare key and the suffixed key
  need entries when both meanings are used.
- **Placeholders and `<tag>` markers must survive translation.** Never drop `{{name}}` or change a
  `Trans` tag name. Do not name a `Trans` tag after a void HTML element such as `<link>`, `<br>`, or
  `<img>`; use `<docsLink>` or `<guideAnchor>` instead.
- **Modules outside the renderer** (`src/shared/**`) carry English source text and are resolved by
  the renderer.

## Kept in English

Keep product names and exact technical identifiers unchanged: `Soma`, `Claude`, `Codex`, `opencode`,
`Notebook`, `MCP`, `ACP`, `API`, `CLI`, `SSH`, `GitHub`, `Python`, `Jupyter`, model names,
`SKILL.md`, `.skill`, `skill://`, `skills/`, `.agents/skills`, `AGENTS.md`, `ssh-agent`,
`setup-token`, file names, commands, paths, and code spans.

## Core terms

| English             | zh-Hans    | Note                                              |
| ------------------- | ---------- | ------------------------------------------------- |
| project             | 项目       |                                                   |
| session             | 会话       |                                                   |
| conversation        | 对话       |                                                   |
| workspace           | 工作区     |                                                   |
| agent               | 智能体     |                                                   |
| subagent            | 子智能体   |                                                   |
| main agent          | 主智能体   |                                                   |
| model               | 模型       |                                                   |
| provider            | 提供商     |                                                   |
| skill               | 技能       |                                                   |
| specialist          | 专家       |                                                   |
| marketplace         | 市场       |                                                   |
| connector           | 连接器     |                                                   |
| shell               | 命令行     |                                                   |
| token (model usage) | 词元       |                                                   |
| token (credential)  | 令牌       |                                                   |
| runtime             | 运行时     |                                                   |
| reasoning effort    | 推理强度   |                                                   |
| running             | 运行中     |                                                   |
| failed (status)     | 失败       |                                                   |
| resume              | 继续       |                                                   |
| prompt              | 提示词     |                                                   |
| system prompt       | 系统提示词 |                                                   |
| computer            | 本机       |                                                   |
| Compute Host        | 计算主机   | Scientific/HPC host                               |
| endpoint            | 端点       |                                                   |
| Marketplace         | 市场       | Generic surface; retain third-party product names |

## Simplified Chinese style

- Use Simplified-only characters. Do not copy Traditional Chinese wording or characters into
  `zh-Hans.json`.
- Use full-width punctuation (`，。：；？`) in prose. Code, paths, and commands keep half-width
  characters.
- Use one half-width space between Chinese and Latin script (`使用 Claude 模型`). Do not split a
  number from a Chinese unit that reads as one word (`5 分钟`, not `5分钟`).
- Use second person 你, never 您. Do not pad imperatives with 请.
- Short labels take no trailing period; full sentences do.
- No exclamation points.
