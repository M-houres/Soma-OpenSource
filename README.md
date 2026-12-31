# Soma

<p align="center">
  AI research workbench for reproducible science — open source, local-first, and model-agnostic.
</p>

<p align="center">
  <a href="https://github.com/M-houres/Soma-OpenSource/releases/tag/v4.6.20-open-source">
    <img alt="Windows x64 preview" src="https://img.shields.io/badge/release-Windows%20x64%20preview-2f9e44?style=flat">
  </a>
  <a href="LICENSE">
    <img alt="License Apache 2.0" src="https://img.shields.io/badge/license-Apache--2.0-7950f2?style=flat">
  </a>
  <a href="docs/open-source/SELF_HOSTING.md">
    <img alt="Self-hosted" src="https://img.shields.io/badge/deploy-self--hosted-4263eb?style=flat">
  </a>
</p>

Soma is an open-source, local-first, model-agnostic AI research workbench, built on the [AIPOCH Open-Science](https://github.com/aipoch/open-science) codebase.

Create a project, describe your research goal in plain language, and let the agents read files, search the web, run Python and R, query scientific data sources, and produce reports, tables, and figures with traceable provenance — all in one workspace. Completed sessions can be exported as portable `.science` research packages for review, handoff, and archiving.

## Configure your own API

Soma does not require a Soma account when you bring your own model API. On the **New research** page, open the model selector and choose **Configure your own API…**. Enter the Base URL, API format, API key (optional for loopback servers), and model ID, then choose **Test & use**.

Soma tests the connection before saving. On success, it saves and activates the provider, switches the current research configuration to the selected model, and closes the dialog. Loopback servers such as Ollama, LM Studio, llama.cpp, and vLLM can use an HTTP Base URL without a key. The API format must be supported by the active agent framework. Beyond your own API, Soma can also use built-in cloud providers and Claude or Codex subscription logins, depending on the selected agent backend.

## Core Capabilities

Soma combines project management, multi-model agent execution, Python and R notebooks, scientific data connectors, immutable artifact versions with provenance, and permissioned human-in-the-loop control in one local workspace. The installed app is the source of truth for changing catalogs, packaging details, and newly added options.

| Area                                          | Core capability                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| --------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Scientific skills**                         | Extend research workflows with **1,072 Soma Skills**: **25 included by default** and **1,047 installable on demand from the signed cloud marketplace** (**565 from the Soma repository library and 482 cloud-imported entries**) across **37 research groups**, with one-click installation and updates. Create Skills through conversation or completed work, and import packages or GitHub sources. Soma Cloud contributions are published after review; local imports do not publish skills.                                          |
| **Connectors**                                | Access scientific resources through **36 built-in connectors**, or add custom local and remote MCP connectors. Manage tool-level permissions and import or export connector configurations.                                                                                                                                                                                                                                                                      |
| **Specialists and delegation**                | Browse **38 Specialists** in the research Specialist library: **3 included with the app** and **35 Soma cloud Specialists**. Create and customize personal Specialists for delegation from the main agent. Specialist packages support import and export; local imports stay on this device and are not published automatically.                                                                                                                                 |
| **Models and agent backends**                 | Use cloud models, compatible custom gateways, or Claude and Codex subscription logins. Choose Claude Code, OpenCode, Codex, or CodeBuddy as the agent backend, with model connection checks, image input, and reasoning controls.                                                                                                                                                                                                                                |
| **Projects, sessions, and research packages** | Organize projects with pinned sessions, message branches, side chats, and recoverable history. Export a **portable `.science` research package** and import it into another project or computer with conversation branches, selected file versions, Notebook records, and verification evidence. Imports are read-only and do not execute code or restore credentials; side chats and bookmarks are excluded, and included files depend on the export selection. |
| **Reviewer**                                  | Enable optional auto-review to check a completed agent turn's responses, execution logs, and related file evidence in a separate context. Get evidence-backed pass, warning, or failure checks, with a bounded cycle of main-agent corrections and re-review when issues are found. Review logs and issue-resolution states remain available; the review is limited to records available for that turn.                                                          |
| **Python, R, notebooks, and HPC**             | Run Python, R, Notebook, and shell workloads locally using managed environments or your own interpreters, with background execution and recorded history. Connect to remote hosts through SSH or submit work through Slurm; remote workloads require the host, software, resources, and permissions described in the remote-compute FAQ.                                                                                                                         |
| **Literature Library**                        | Import and manage references and PDFs with collections, tags, project links, notes, and duplicate merging. Find open-access full text, read PDFs and extract figures and tables, and use library sources in conversations for AI-assisted analysis. Generate bibliographies in your chosen citation style and export references as BibTeX or RIS.                                                                                                                |
| **Scientific files and previews**             | Upload individual files up to **10 GiB**, organize project files, and preview scientific data, PDFs, Office documents, images, code, and molecular structures. This upload limit does not guarantee that a model can read an entire file: model context, attachment parsing, and previews have separate limits. Large files usually need chunked reading or analysis with code.                                                                                  |
| **Artifacts and provenance**                  | Keep immutable artifact versions with available producer code, inputs, execution history, environment information, and review evidence. In the desktop app, replay eligible versions with a complete recipe, required inputs, and a usable runtime, then compare outputs and export verification records. Missing evidence may prevent verification, and replay checks do not establish scientific validity.                                                     |

## Quick Start

### Download the preview build

The current public build is the **Windows x64 preview** on the [v4.6.20-open-source release page](https://github.com/M-houres/Soma-OpenSource/releases/tag/v4.6.20-open-source). It is an unsigned pre-release installer for review and testing; Windows may show an unknown-publisher warning.

Follow the setup wizard: **Environment → Data location → Agent runtime → Model provider → Notebook runtime**. Complete the required environment and agent-runtime checks and test your model connection. Python and R Notebook setup is optional; Notebook and data-location settings can be changed later.

### Build from source

Prerequisites: Node.js 24 (see [`.nvmrc`](.nvmrc)) with npm, Git, and an Electron-supported desktop platform. Python and R are optional.

```bash
git clone https://github.com/M-houres/Soma-OpenSource.git
cd Soma-OpenSource
npm ci
npm run dev
```

For a production-style build, run `npm run build`, `npm run build:win`, `npm run build:mac`, or `npm run build:linux`. Some release commands require platform signing credentials or Soma-specific release infrastructure that is not included in the open-source repository.

See [SELF_HOSTING.md](docs/open-source/SELF_HOSTING.md) for self-hosting and model configuration, the [development quick reference](docs/development-quick-reference.md) for build commands, and the [standalone runtime guide](docs/standalone-runtime.md) for the localhost Web UI and CLI runtime.

## Data, Permissions, and Trust

Soma stores project data, settings, artifact versions, and provenance evidence on the local computer. API Keys are kept locally and use the operating system's secure credential storage when it is available. Logs are local and are not uploaded automatically.

External data flow is still possible and should be reviewed:

- Model requests send the prompt and necessary context to the selected model provider.
- Web searches and remote connectors send their displayed parameters to external services.
- Local connectors may execute trusted commands on the computer.
- The application can also contact update servers, marketplace catalogs, and runtime or model download services.
- Attachments, `@` references, logs, and generated reports may contain sensitive research data.

Choose the narrowest permission profile that fits the task:

| Mode                 | Behavior                                                                                                                   | Recommended use                                           |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| `Ask for approval`   | Requests approval for actions not already covered by scoped grants or trusted application tool policies                    | New workflows, sensitive data, unfamiliar scripts         |
| `Auto-approve edits` | Uses the backend's native auto review when available; otherwise automatically allows clearly low-risk workspace operations | Trusted file-editing work with controlled external access |
| `Full access`        | Automatically allows edits, commands, network, and connectors                                                              | Clearly scoped, fully trusted, unattended work            |

The effective profile depends on the selected backend and existing grants. Connector, tool, and compute-network policies also apply; check the effective mode shown by the app. Review connector parameters and tool activity before approving them. Never include API Keys, access tokens, patient identifiers, unpublished data, or sensitive local paths in screenshots or public issue logs.

## Open-Source Documentation

- [License scope](docs/open-source/LICENSE_SCOPE.md) — Soma-owned code and Skills, plus third-party exceptions.
- [Self-hosting](docs/open-source/SELF_HOSTING.md) — building, running, and bringing your own API.
- [Open-source release](docs/open-source/OPEN_SOURCE_RELEASE.md) — release scope and verification.

## License

Apache License 2.0 — see [LICENSE](LICENSE) and [NOTICE](NOTICE). Third-party dependencies and Skills are summarized in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). For the scope of the Soma-owned Skill relicense and the third-party exceptions, see [docs/open-source/LICENSE_SCOPE.md](docs/open-source/LICENSE_SCOPE.md).

## Contributing

Issues and pull requests are welcome in this repository. Before posting logs or screenshots, remove API Keys, tokens, private file paths, unpublished data, patient identifiers, and other sensitive material. See [CONTRIBUTING.md](CONTRIBUTING.md) for the development workflow.
