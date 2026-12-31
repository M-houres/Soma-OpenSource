# Self-hosting Soma

Soma is a local-first desktop application with an optional self-hostable operations service.
This guide covers the open-source distribution. It does not contain Soma's production
credentials, deployment records, or signing keys.

## 1. Desktop application from source

Prerequisites:

- Node.js 24 (see `.nvmrc`) with npm
- Git
- A desktop platform supported by Electron (Windows, macOS, or Linux)
- Python and/or R are optional; Notebook runtimes can also be installed by the app

```bash
npm ci
npm run dev
```

For a production-style build:

```bash
npm run build
npm run build:win     # Windows installer
npm run build:mac     # macOS
npm run build:linux   # Linux
```

See `package.json` for the complete build and test commands. Some release commands require
platform signing credentials or Soma-specific release infrastructure; those credentials are not
included in the open-source repository.

## 2. Model access and your own API

Soma does not require a Soma account when you bring your own model API.

1. Open **New research**.
2. Open the model selector and choose **Configure your own API…**.
3. Enter the Base URL, API format (Messages, Chat Completions, or Responses), API key, and model
   ID.
4. Choose **Test & use**.

Soma tests the connection before saving. A successful test saves and activates the provider,
switches the current research configuration to the selected model, and closes the dialog. The
API key is stored locally using the operating system credential store when available. Loopback
servers such as Ollama, LM Studio, llama.cpp, and vLLM can use an HTTP Base URL without a key.

The API format must be supported by the active agent framework. If the dialog says the format is
not usable, choose a supported format or change the agent framework first.

Cloud models and Soma-hosted services remain optional. Their endpoints and availability depend
on the service you configure.

## 3. Optional Soma Ops service

`services/soma-ops` is the self-contained commercial operations backend: PostgreSQL ledger,
phone login, credit/order APIs, admin console, and migrations. It is optional for using Soma with
your own model API.

```bash
cd services/soma-ops
cp .env.example .env
# Set at least POSTGRES_PASSWORD, DATABASE_URL, and OTP_PEPPER.
npm ci
docker compose up -d postgres
npm run db:migrate
npm run db:seed

# Create the first administrator. The command prompts for the password without echo.
ADMIN_EMAIL=admin@example.com npm run admin:create
npm run dev
```

Or run the full stack with Docker Compose:

```bash
cd services/soma-ops
cp .env.example .env
# Review every value in .env before starting.
docker compose up -d --build
```

The service listens on `http://127.0.0.1:8088` by default. See
`services/soma-ops/README.md` and `services/soma-ops/deploy/README.md` for migrations, backups,
MFA, and deployment details. Run integration tests only against a dedicated test database; they
can drop the test schema.

Do not reuse Soma's production `.env`, signing keys, payment provider credentials, SMS provider
credentials, or operator accounts. Create your own.

## 4. Optional website

The static website generator lives in `website/`. It builds the public catalog, skill detail
pages, and downloadable skill packages from the local resources:

```bash
node website/scripts/build-site.mjs
```

The generator's site URL, contact email, and search-engine key default to Soma's public site
values. Set `SOMA_SITE_URL`, `SOMA_CONTACT_EMAIL`, and `SOMA_INDEXNOW_KEY` before running the
generator to publish your own instance.

## 5. Verifying the open-source release

```bash
node scripts/opensource/relicense-soma-owned-skills.mjs --check
node scripts/opensource/align-cloud-skill-license-metadata.mjs --check
node scripts/opensource/generate-third-party-notices.mjs --check
node scripts/opensource/build-public-snapshot.mjs --check
```

The snapshot command verifies that a prepared public tree excludes internal operations records,
local paths, quarantined content, and credential-bearing files. See
[`LICENSE_SCOPE.md`](LICENSE_SCOPE.md) for the license scope.
