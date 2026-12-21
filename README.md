# Scopelight

**Enterprise PCI DSS compliance management, with AI-assisted assessment.**

Scopelight gives merchants, compliance teams and their assessors one place to define PCI scope, keep compliance registers current, collect evidence and track status against PCI DSS. It is multi-tenant, role-based, fully audited and cloud-native, and it is built to bring AI into the compliance workflow without giving up control of what is recorded.

The name joins PCI *scope*, where every assessment starts, with *light*: clear visibility of what is in scope, what is compliant and what needs attention.

![Node.js 22](https://img.shields.io/badge/Node.js-22-339933?logo=nodedotjs&logoColor=white)
![React 19](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)
![PostgreSQL 16](https://img.shields.io/badge/PostgreSQL-16-4169E1?logo=postgresql&logoColor=white)
![Azure Container Apps](https://img.shields.io/badge/Azure-Container%20Apps-0078D4?logo=microsoftazure&logoColor=white)

---

## Contents

- [Capabilities](#capabilities)
- [AI-assisted compliance](#ai-assisted-compliance)
- [Enterprise security](#enterprise-security)
- [Architecture](#architecture)
- [Compliance scoring](#compliance-scoring)
- [Getting started](#getting-started)
- [Testing](#testing)
- [Deployment](#deployment)
- [Roadmap](#roadmap)

---

## Capabilities

### PCI scope management
- Merchant profiles and acquiring banks
- Payment channels with MID, SAQ type and Attestation of Compliance (AOC) validity
- Locations, payment processors, products and systems, all linked to the channels they support
- PCI units arranged as an organisation tree

### PCI DSS assessments
- The PCI DSS v4.0.1 requirement list: all 280 requirements, each with a one-line summary in our own words, who it applies to, how often it is due and the SAQs that include it
- Assessments for one SAQ (all ten v4.0.1 SAQs, including SPoC and the January 2025 revision of SAQ A) or a Report on Compliance, covering the payment channels that share that SAQ
- An answer for every requirement: In Place, In Place with CCW, Not Applicable or Not in Place, plus Not Tested for SAQ D and a ROC. Answers that need an explanation in an SAQ appendix can't be saved without one
- Evidence for each requirement: link any record, or any document attached to one
- Progress for each principal requirement, sign-off by a merchant admin, and an Excel export for the QSA or acquirer with the SAQ appendices

### Compliance registers
- **Assets**, **risks**, **policies**, **projects** and **third parties**, with links between records in both directions
- Policies linked to the PCI DSS requirements they cover
- **QSA audits** and quarterly **ASV scans**
- **Training & awareness** and **PCI requests**
- Bulk upload from Excel or CSV with row-by-row validation, and Excel export from every register

### Evidence and collaboration
- Attach SAQs, AOCs, reports, diagrams and photos to any record by drag and drop
- Comments and an activity timeline on every record
- Archive and restore, singly or in bulk

### Compliance visibility
- A dashboard scoring 12 compliance areas, with assessment progress, an overall status and upcoming deadlines
- Deadline alerts in the application shell
- Global search across all registers (Ctrl+K or /)

### User experience
- Responsive, keyboard-accessible interface with light and dark themes
- One status scale everywhere: green (90% and above), amber (60–89%), red (below 60%)
- Sectioned forms with searchable pickers, inline validation and a sticky save bar
- A four-step import wizard: download template, upload, review errors, import

---

## AI-assisted compliance

Scopelight's AI layer is designed to cut the manual effort in PCI DSS compliance: reading evidence, mapping data, answering questions and preparing for assessment. AI drafts; people decide.

| Capability | What it does | Status |
|---|---|---|
| **Evidence reader** | Reads supplier AOCs, ASV scan reports and SAQs, and proposes field values (such as validity dates and scan results) with the passage each value came from | Planned |
| **Smart import** | Maps unfamiliar spreadsheet columns to Scopelight fields during bulk upload | Planned |
| **Compliance assistant** | Answers questions across all registers, cites the records it used, and proposes changes for approval | Planned |
| **Gap analysis and QSA prep pack** | Works through PCI DSS requirements 1–12, drafts responses with evidence, flags gaps as risks or projects, and produces an Excel pack for the assessor | Planned |
| **Deadline watcher** | Detects expiring AOCs, overdue scans and other deadlines nightly, and drafts reminders and a weekly digest | Planned |

### AI governance

Every AI capability follows the same controls:

- **Opt-in per organisation.** AI is off by default; a merchant admin enables it.
- **Human approval.** AI changes are saved as proposals. Approving one applies it through the same validation as the forms, and the audit trail records who approved it.
- **No cardholder data.** Every request is screened for card numbers (Luhn-validated) before it leaves the platform.
- **Tenant-safe by design.** Organisation and role always come from the signed-in session, never from the model. Auditors get read-only tools.
- **Prompt-injection resistant.** Document text is treated as data. Content in a supplier document cannot change a record without human approval.
- **Fully audited and capped.** Every AI action and tool call is logged, with monthly usage limits per organisation.
- **Server-side only.** The browser never calls the AI service, and API keys are held as platform secrets.

See the [implementation plan](docs/implementation-plan.md) for design detail and delivery phases.

---

## Enterprise security

Scopelight stores PCI compliance records, not cardholder data. Its own controls follow PCI DSS v4.0.1 where they apply.

| Area | Control |
|---|---|
| **Multi-tenancy** | Every query is scoped to the user's organisation, and linked records are checked to belong to the same organisation |
| **Access control** | Four roles: platform admin, merchant admin, merchant user, and auditor (read only). Only admins manage users or permanently delete records, and only after archiving |
| **Authentication** | bcrypt password hashing (cost 12); minimum 12 characters with letters and numbers (Req. 8.3.6) |
| **Account protection** | 30-minute lockout after 10 failed sign-ins (Req. 8.3.4); sign-in rate limiting per IP address |
| **Sessions** | 15-minute idle sign-out (Req. 8.2.8); 8-hour session cookie with `HttpOnly`, `Secure` and `SameSite=Strict` |
| **Web protection** | CSRF defence on state-changing calls; strict Content Security Policy and security headers (Helmet) |
| **Audit trail** | Sign-ins, failed sign-ins, creates, updates, archives, deletes, uploads, imports and exports, with user, time and IP address (Req. 10) |
| **File handling** | File type allow-list and size limit; files held privately in Blob Storage and served only through the API |
| **Secrets and transport** | No secrets in code; secrets held in the platform's secret store; TLS to the database with certificate verification |

---

## Architecture

| Layer | Technology |
|---|---|
| **Frontend** | React 19 single-page application, Vite, TypeScript, TanStack Query, Mantine design system |
| **API** | Node.js 22, Express, TypeScript, Zod validation |
| **Data** | PostgreSQL 16 via Prisma ORM, with versioned migrations |
| **Documents** | Azure Blob Storage (local disk in development) |
| **Hosting** | Single Docker container on Azure Container Apps, scaling to zero when idle |
| **Configuration** | Environment variables and Container Apps secrets |

### Metadata-driven design

The API and the UI are both driven by one metadata file, [`shared/entities.ts`](shared/entities.ts). Each register is declared once (fields, types, links and list columns). From that declaration:

- the **API** derives validation, tenant-scoped queries, and Excel import and export
- the **UI** derives list pages, forms and detail pages

Adding a register means one entry in `shared/entities.ts` and one Prisma model.

The design system lives in [`web/src/theme.ts`](web/src/theme.ts) and [`web/src/styles.css`](web/src/styles.css): Inter and JetBrains Mono type, a blue brand colour, and the shared compliance status scale.

### Repository layout

```
web/       React application (dashboard, registers, record forms and detail, bulk upload, users, audit log)
server/    Express API, Prisma schema and migrations, seed data
shared/    Register metadata shared by API and UI, and the PCI DSS requirement data (shared/standards)
infra/     Bicep templates: shared Azure resources (main.bicep) and the Container App (app.bicep)
deploy/    GitHub Actions setup script and the standalone Azure deployment script
.github/   GitHub Actions workflows: Infrastructure and Application
e2e/       Browser end-to-end smoke test
docs/      Design and implementation plans
```

---

## Compliance scoring

Each area scores 0–100%: **Compliant** (90 and above), **At risk** (60–89) or **Non-compliant** (below 60). The overall score is the average of the areas.

| Area | Rule |
|---|---|
| Payment channels | Share with an SAQ type and an unexpired AOC |
| Payment processors | Share marked PCI compliant with an unexpired AOC |
| PCI team | 100% with a PCI lead and 2+ members; 50% with members but no lead |
| Training & awareness | Share completed in the last 12 months |
| PCI requests | Share not left waiting more than 30 days |
| Policies | Share approved and reviewed in the last 12 months |
| Assets | Share with a completed risk assessment |
| Projects | Share not overdue |
| QSA report | Latest QSA: Pass and not yet due = 100%; Pending = 50% |
| ASV scan | Latest ASV: Pass within 90 days = 100%; within 120 days = 50% |
| Risks | 100, minus 20 per open high, 5 per open medium and 10 per overdue risk |
| Third parties | Share marked PCI compliant with an unexpired AOC |

---

## Getting started

### Prerequisites

- **Docker Desktop**, or
- **Node.js 22** and **PostgreSQL 16**

### Option 1: Docker (recommended)

```bash
docker compose up --build
```

Open http://localhost:8080. The first start creates the database and loads demo data.

- `Ctrl+C` stops the stack; `docker compose down -v` also deletes the database.
- A Prisma warning about OpenSSL in the start-up log is harmless.
- If port 8080 is in use, change `"8080:8080"` in `docker-compose.yml` (for example to `"8090:8080"`).

### Option 2: Node.js and PostgreSQL

1. Create the database, for example with `psql` as the `postgres` user:

   ```sql
   CREATE USER pci WITH PASSWORD 'pci_dev';
   CREATE DATABASE pci OWNER pci;
   ```

2. Install dependencies and create the environment file:

   ```bash
   npm install
   cp server/.env.example server/.env    # Windows: copy server\.env.example server\.env
   ```

3. Edit `server/.env`: set `JWT_SECRET` to a long random string, and update `DATABASE_URL` if your database settings differ.

4. Apply migrations, load demo data, build and start:

   ```bash
   cd server
   npx prisma migrate deploy
   npx prisma generate
   npm run db:standards                  # the PCI DSS requirement list; run again after it changes
   npm run db:seed
   cd ..
   npm run build
   npm start                             # UI and API on http://localhost:8080
   ```

### Development mode

Run the API and UI with hot reload in two terminals, then open http://localhost:5173:

```bash
npm run dev -w server
npm run dev -w web
```

### Demo accounts

The seed creates 12 sample merchant organisations with fictional data. The password for every account is `DemoPass2026!` (or `DEMO_PASSWORD` if set when seeding).

| Email | Role |
|---|---|
| merchant@wexmoor.demo | Merchant admin |
| analyst@wexmoor.demo | Merchant user |
| qsa@auditco.demo | Auditor (read only) |
| admin@scopelight.demo | Platform admin (select a merchant first) |

Each organisation has its own `merchant@<key>.demo` and `analyst@<key>.demo` accounts, for example `merchant@corvane.demo`, and an SAQ B-IP assessment in progress for its card-present channel. To reset the demo data: `cd server && npx tsx prisma/seed.ts --reset`. On Azure, use the **Reset demo data** workflow (see [Resetting the demo data](#resetting-the-demo-data)).

---

## Testing

```bash
npm test                        # unit tests (no database needed)
npm run build && npm start      # serves UI and API on :8080
npm run test:e2e                # requires Chrome; set CHROME=/path/to/chrome if not /usr/bin/google-chrome
```

The end-to-end suite signs in as each role and covers the dashboard, global search, the risk lifecycle (create, edit, resolve), document upload, comments, the activity timeline, register search, CSV bulk upload, Excel export, archive and restore, policy requirement links, a whole SAQ A assessment (start, answer every requirement, explanations, evidence, completion and Excel export), the audit trail, user management, dark mode, auditor read-only access and platform admin organisation switching. Screenshots are saved to `e2e/screenshots/`.

> **Note:** sign-in is limited to 20 attempts per IP address every 15 minutes. Running the suite many times in a row returns "Too many requests" until the window passes or the server restarts.

---

## Deployment

Scopelight deploys to Azure in one of two ways:

- **GitHub Actions** (recommended): two pipelines, one for infrastructure and one for the application, with dev and prod environments. See below.
- **Deployment script**: a single command from your machine, suited to a quick trial. See [Deployment script](#deployment-script).

Each approach names its resources differently. Use only one per resource group.

### GitHub Actions

| Workflow | File | Deploys | Runs on |
|---|---|---|---|
| **Infrastructure** | [`.github/workflows/infra.yml`](.github/workflows/infra.yml) | [`infra/main.bicep`](infra/main.bicep): Log Analytics, Container Apps environment, Container Registry, PostgreSQL Flexible Server, Storage account, Key Vault, managed identity | Push to `main` touching `infra/main.*` (to dev); pull requests (what-if only); manual run (dev or prod) |
| **Application** | [`.github/workflows/app.yml`](.github/workflows/app.yml) | Typechecks and builds the code, builds the image, pushes it to the registry and deploys [`infra/app.bicep`](infra/app.bicep) (the Container App), then smoke-tests `/api/health` | Push to `main` touching app code (to dev); pull requests (build only); manual run (dev or prod, optional rollback) |

The application pipeline reads the names it needs from the outputs of the latest infrastructure deployment (`scopelight-infra` in the resource group). Neither pipeline stores Azure credentials. GitHub signs in to Azure with OIDC (workload identity federation), and the app reads its secrets from Key Vault through its managed identity. Images are pulled from the registry the same way; the registry admin user is disabled.

#### One-time setup

Requirements: the [Azure CLI](https://aka.ms/installazurecli), the [GitHub CLI](https://cli.github.com) and permission to create Entra app registrations and role assignments in the subscription. On Windows, use Git Bash.

```bash
az login
gh auth login
bash deploy/github-setup.sh dev        # and later: bash deploy/github-setup.sh prod
```

For each environment, [`deploy/github-setup.sh`](deploy/github-setup.sh):

1. creates the resource group `rg-scopelight-<env>` and registers the Azure resource providers
2. creates the Entra app registration `github-scopelight-<env>` with a federated credential for this repository's `<env>` GitHub environment
3. grants that identity **Contributor** on the resource group, plus **Role Based Access Control Administrator** restricted to granting AcrPull and Key Vault Secrets User
4. creates the GitHub environment and fills in its variables and secrets (generated randomly, never displayed, except the demo password, which is shown once)
5. for `prod`, adds you as a required reviewer, so every prod deployment waits for approval

Options go in front of the command, for example `LOCATION=centralus bash deploy/github-setup.sh dev`: `LOCATION` (default `eastus`), `RG`, `APP` and `SEED_DEMO` (default `true`). The script can be run again safely: existing secrets are kept.

#### First deployment

1. Push the workflows to `main`, or open **Actions > Infrastructure > Run workflow** and choose the environment. The first run takes about 10–15 minutes, mostly creating the database server.
2. Then run **Actions > Application > Run workflow** for the same environment. The run summary shows the app URL.

After that, pushes to `main` deploy to dev automatically. To deploy to prod, run either workflow manually and choose `prod`.

#### GitHub environment settings

Set these in **Settings > Environments > _env_**. The setup script fills them in.

| Name | Kind | Description |
|---|---|---|
| `AZURE_CLIENT_ID`, `AZURE_TENANT_ID`, `AZURE_SUBSCRIPTION_ID` | Variable | Identity GitHub signs in as |
| `AZURE_RESOURCE_GROUP` | Variable | Target resource group |
| `APP_NAME` | Variable | Resource name prefix (default `scopelight`) |
| `SEED_DEMO` | Variable | `true` loads the demo organisations when the database has no users |
| `MIN_REPLICAS`, `MAX_REPLICAS` | Variable | Optional; default `0` and `1`. Set `MIN_REPLICAS` to `1` to avoid cold starts |
| `POSTGRES_SKU`, `POSTGRES_TIER` | Variable | Optional; default `Standard_B1ms` and `Burstable` |
| `POSTGRES_LOCATION` | Variable | Optional region for the database server only, for subscriptions that may not create PostgreSQL servers in the main region (Azure reports "Provisioning is restricted in this region"). Default: the resource group's region |
| `POSTGRES_ZONE` | Variable | Optional availability zone for the database server, for example `1`. Set it if Azure reports `SkuNotAvailable`: some regions offer a size only in some zones (`az postgres flexible-server list-skus -l <region>` lists them) |
| `POSTGRES_ADMIN_PASSWORD` | Secret | Database administrator password |
| `JWT_SECRET` | Secret | Session signing key. Changing it signs everyone out |
| `DEMO_PASSWORD` | Secret | Optional password for the demo accounts |

Secrets go from GitHub into Key Vault when the infrastructure pipeline runs. After changing one, run **Infrastructure** and then **Application** so the app picks up the new value.

#### Rolling back

Run **Application** manually with `image_tag` set to the commit SHA of an earlier release. The pipeline skips the build and deploys that image from the registry.

#### Resetting the demo data

The app loads the demo organisations only into an empty database, so a change to `server/prisma/seed.ts` doesn't reach a database that already has data. To load it again in dev, run **Actions > Reset demo data > Run workflow** and type `RESET`. It deletes every organisation, user, record and audit entry in the dev database, then runs the seed. The PCI DSS requirement list stays. The runner gets through the database firewall for the length of the run only. The workflow has no prod option, on purpose.

#### Differences between dev and prod

`infra/main.bicep` switches on `environmentName`:

| Setting | dev | prod |
|---|---|---|
| Database backup retention | 7 days | 35 days |
| Database storage auto-grow | Off (stays within the free 32 GiB) | On |
| Storage redundancy | LRS | ZRS |
| Key Vault soft delete | 7 days | 90 days, with purge protection |

Key Vault names are global and remain reserved while soft-deleted. If you delete a resource group and deploy it again, first recover or purge the old vault (`az keyvault list-deleted`).

### Deployment script

[`deploy/azure-deploy.sh`](deploy/azure-deploy.sh) provisions all resources from your machine and prints the application URL and demo password when it finishes. The first run takes about 15–20 minutes. The script can be run again safely: it skips resources that already exist and resumes where an earlier run stopped.

#### Provisioned resources

All resources are created in the resource group `rg-scopelight`:

| Resource | Configuration |
|---|---|
| Azure Database for PostgreSQL Flexible Server 16 | Burstable B1ms, 32 GB; TLS with certificate verification |
| Storage account | Private Blob Storage for documents |
| Azure Container Registry | Basic tier |
| Azure Container Apps | 0.5 vCPU, 1 GiB, scales to zero |

The database connection string, signing key, storage key and demo password are stored as Container Apps secrets, never in the image. Migrations run on container start.

#### Option 1: Local machine with Docker

Works with any Azure subscription. Requires the [Azure CLI](https://aka.ms/installazurecli) and Docker Desktop. On Windows, use Git Bash.

```bash
az login
bash deploy/azure-deploy.sh
```

#### Option 2: Azure Cloud Shell

No local tools required. The image is built in Azure (ACR Tasks), which needs a pay-as-you-go subscription; free trial and credit-based subscriptions block it.

1. Open Cloud Shell at https://portal.azure.com and choose **Bash**.
2. Upload `scopelight-source.zip` (Manage files > Upload), then run:

   ```bash
   mkdir scopelight && cd scopelight && unzip ../scopelight-source.zip
   bash deploy/azure-deploy.sh
   ```

Cloud Shell times out after 20 minutes without input and removes uploaded files. If that happens, upload the archive again and rerun the same commands.

#### Configuration

Set options in front of the command, for example `LOCATION=centralus bash deploy/azure-deploy.sh`:

| Variable | Default | Description |
|---|---|---|
| `LOCATION` | `eastus` | Azure region. Choose another if your subscription restricts the region |
| `DEMO_PASSWORD` | Random, printed at the end | Password for the demo accounts |
| `BUILD` | `local` when Docker is running, otherwise `acr` | Where the container image is built |

To roll out a code change: `bash deploy/azure-deploy.sh update`.

#### Operations

```bash
az containerapp logs show -g rg-scopelight -n scopelight --follow          # stream application logs
az containerapp update -g rg-scopelight -n scopelight --min-replicas 1     # keep one instance warm (no cold start)
az containerapp secret show -g rg-scopelight -n scopelight --secret-name demo-password --query value -o tsv   # demo password
az containerapp secret show -g rg-scopelight -n scopelight --secret-name db-url --query value -o tsv          # database connection string
az group delete -n rg-scopelight                                            # remove all resources
```

With scale to zero, the first request after an idle period takes 20–40 seconds. To connect a database client such as pgAdmin, first allow your IP address under the PostgreSQL server's **Networking** settings.

### Cost

On an [Azure free account](https://azure.microsoft.com/free/), the database server (Burstable B1ms, 32 GiB storage, high availability off) is free for 12 months: 750 compute hours a month, which covers one server running all month. Some regions restrict new B1ms servers for free accounts; set `POSTGRES_LOCATION` (and `POSTGRES_ZONE` if needed) to use another region for the database only. The container registry (Basic, about $5 a month) is not part of the free services, and prod's zone-redundant storage is not covered by the free storage allowance.


Expect roughly $20–25 a month without free-tier allowances: about $12 for the database server, $4 for database storage and $5 for the container registry. Container Apps usage for light workloads usually falls within Azure's monthly free grant. Prices vary by region; use the [Azure pricing calculator](https://azure.microsoft.com/pricing/calculator/) for an estimate.

### Production hardening

For production environments, additionally:

- store secrets in Azure Key Vault (the GitHub Actions deployment already does)
- restrict the database to a private network
- set `--min-replicas 1` to avoid cold starts
- enable Microsoft Entra ID single sign-on with MFA

---

## Roadmap

| Area | Planned work |
|---|---|
| **Prioritized Approach** | Prioritized Approach milestones for each requirement |
| **Rules engine** | Dashboard scoring driven by a versioned rule file keyed to PCI DSS requirements |
| **New v4.0.1 records** | Payment page scripts (6.4.3), tamper detection (11.6.1), targeted risk analyses (12.3.1), scope confirmations (12.5.2), penetration and segmentation tests, and supplier responsibility matrices (12.8.5) |
| **AI** | Evidence reader, smart import, compliance assistant, gap analysis and QSA prep pack, deadline watcher ([details](#ai-assisted-compliance)) |
| **Notifications** | E-mail reminders, weekly digests and per-user preferences |
| **Future standards** | Version upgrade path with requirement mapping when PCI SSC publishes the next PCI DSS version |

The full plan, with phases, decisions and risks, is in [docs/implementation-plan.md](docs/implementation-plan.md).
