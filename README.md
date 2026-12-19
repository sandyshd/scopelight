# Scopelight

Scopelight is a PCI DSS compliance management web app for merchants. It is a modernized rebuild of the **PCI Compliance web application** (ASP.NET WebForms, .NET 3.5/4.0, SQL Server, 2014–2016), keeping the same business capabilities on a modern, cloud-native stack.

The name joins PCI *scope*, where every assessment starts, with the "Speed of Light" set-up wizard of the original application.

A merchant uses it to:

- define PCI scope: merchant profile, acquiring banks, payment channels (MID, SAQ type, AOC), locations, processors, products and systems
- keep the asset, risk, policy, project and third-party registers current, including bulk upload from Excel/CSV
- track QSA audits, quarterly ASV scans, staff training and PCI requests
- attach evidence (SAQs, AOCs, reports, pictures, diagrams) and comments to any record
- see compliance status across 12 areas on one dashboard, with upcoming deadlines
- keep a full audit trail of sign-ins and changes

## Architecture

| Layer | Legacy (2016) | Modernized |
|---|---|---|
| UI | ASP.NET WebForms (.aspx, master pages, postbacks), jQuery, Uploadify | React 19 single-page app (Vite, TypeScript, TanStack Query) on the Mantine design system, with light and dark themes; responsive and keyboard accessible |
| API | Code-behind + BLL/DAL class libraries | Node.js 22 + Express REST API in TypeScript, Zod validation |
| Data | SQL Server, ~90 tables, stored procedures | PostgreSQL 16, 22 tables via Prisma ORM with versioned migrations |
| Files | Local folders on the web server (`RiskDocuments`, `SAQ_AOC_Documents`, ...) | Azure Blob Storage (local disk in development) |
| Hosting | IIS on a Windows server | One Docker container on Azure Container Apps (scales to zero) |
| Config | Plaintext connection strings in Web.config | Environment variables / Container App secrets |

The API and UI are both driven by one metadata file, [`shared/entities.ts`](shared/entities.ts). Each register is declared once (fields, types, links, list columns); the API derives validation, tenant-safe queries, Excel import/export, and the UI derives list pages, forms and detail pages from it. Adding a register means adding one entry there and one Prisma model.

### User interface

The UI is built on a small design system ([`web/src/theme.ts`](web/src/theme.ts), [`web/src/styles.css`](web/src/styles.css)) on top of Mantine: Inter and JetBrains Mono type, a blue brand colour, and one green / amber / red scale for compliance status everywhere (90% and above, 60–89%, below 60%).

- **App shell**: grouped sidebar with live record counts, workspace switcher for platform admins, deadline alerts, user menu, light/dark mode.
- **Global search**: press Ctrl+K (or /) to search every register and jump to any page.
- **Registers**: search, filters, sortable columns, row actions, multi-select bulk archive/restore, pagination, Excel export.
- **Records**: tabs for overview, linked records (both directions), documents (drag-and-drop upload), comments and an activity timeline from the audit trail.
- **Forms**: sectioned layout with searchable pickers, date pickers, inline validation and a sticky save bar.
- **Bulk upload**: a four-step wizard (template, upload, review errors row by row, import).

```
web/      React app (pages: Dashboard, RegisterList, RecordForm, RecordDetail, BulkUpload, Users, AuditLog, ...)
server/   Express API, Prisma schema and migrations, seed data
shared/   Register metadata shared by API and UI
deploy/   Azure deployment script
e2e/      Browser smoke test
```

## Legacy to modern mapping

| Legacy screens / tables | Modern register |
|---|---|
| PCI Speed of Light set-up: Merchant Profile tab, acquiring bank popup | Merchant profiles, Acquiring banks |
| `PCI_Scope.aspx`, `PaymentChannelDetails.aspx`; `PCIScopeMaster`, `ChannelMaster`, `PCIScope*Master` | Payment channels (linked locations, processors, products, systems, third parties) |
| `PCILocation.aspx`, `PCILocationMultipleUpload.aspx`; `LocationMaster` | Locations (+ bulk upload) |
| `PaymentProcessor.aspx`; `ProcessorMaster` | Payment processors |
| `PCIProduct.aspx`, `ReferenceSystem.aspx`; `ProductMaster`, `SystemMaster` | Products, Systems |
| `AssetRegister/Registration/Details/MultipleUpload.aspx`; `AssetCommentMaster`, `PolicyAssetMaster`, `ProjectAssetMaster` | Assets (+ bulk upload, comments, documents) |
| `RiskRegister/Registration/Details/Resolution.aspx`; `RiskResolution`, `Risk*Master` link tables | Risks (rating, owner, resolve-by, resolution, links to assets, channels, policies, projects, third parties) |
| `PolicyRegister/Registration/Details.aspx`; `PolicyMaster`, `Policy*Master` | Policies |
| `ProjectRegister/Registration/Details.aspx`; `ProjectMaster`, `ProjectEscalationMaster`, `MilestonesMaster` | Projects |
| `ThirdPartyRegister/Details.aspx`; `ThirdPartyMaster`, `ThirdParty*Master` | Third parties |
| `QSARegister`, `ASVRegister`, `QSAReview`, `ASVReview`; `QSAReviewMaster`, `ASVReviewMaster` | QSA / ASV reviews |
| `PCITrainingAndAwarenessRegister.aspx` | Training & awareness |
| `PCIRequest*.aspx`, `NewPCIScopeRequestRegister.aspx` | PCI requests |
| `CustomerDepartment.aspx`, `OrganisationTree.aspx`; `DeptMaster` | PCI units (with parent/child tree) |
| `PCIComplianceStatus.aspx`, `PCI_Compliance_Status.rdlc` graph | Compliance dashboard (same areas, explicit scoring rules) |
| `CustomerLogin`, `CustomerUserMaster`, `AdminMaster`, `UserRole`, `RoleMaster`, `MenuRoleMaster` | Users with 4 roles: platform admin, merchant admin, merchant user, auditor (read only) |
| Admin `CustomerList`, `CompanyRegistrationRequest` | Merchant organisations (multi-tenant) |
| `*DocumentMaster` tables + upload folders | One `Document` table + Blob Storage |
| `ErrorLog` | `AuditLog` (who, what, when, IP) plus server error logging |

Not migrated in this version: LiveChat, FastTrack wizard, Level 4 module, Help content editor, e-mail notifications, Prioritized Approach milestones.

## Compliance scoring

Each area scores 0–100% (90+ Compliant, 60–89 At risk, below 60 Non-compliant). Overall is the average.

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
| QSA report | Latest QSA: Pass and not yet due = 100%, Pending = 50% |
| ASV scan | Latest ASV: Pass within 90 days = 100%, within 120 days = 50% (quarterly scans) |
| Risks | 100 minus 20 per open high, 5 per open medium, 10 per overdue risk |
| Third parties | Share marked PCI compliant with an unexpired AOC |

## Security controls

- Passwords hashed with bcrypt (cost 12); minimum 12 characters with letters and numbers (PCI DSS 8.3.6)
- Account locks for 30 minutes after 10 failed sign-ins (8.3.4); sign-in rate limit per IP
- 15-minute idle sign-out in the browser (8.2.8); 8-hour session cookie, `HttpOnly`, `Secure`, `SameSite=Strict`
- CSRF defence: state-changing API calls require a custom header
- Strict Content Security Policy and security headers (Helmet)
- Tenant isolation: every query is scoped to the user's organisation, and linked records are checked to belong to the same organisation
- Role-based access: auditors are read only; only admins can manage users or permanently delete (only after archiving)
- Audit trail of sign-ins, failed sign-ins, creates, updates, archives, deletes, uploads, imports and exports (Req. 10)
- Upload type allow-list and size limit; files stored privately in Blob Storage and served only through the API
- No secrets in code; database connections use TLS

The app stores PCI compliance records, not cardholder data.

## Run locally

**With Docker** (simplest): install Docker Desktop, then in the project folder run

```bash
docker compose up --build
# open http://localhost:8080 (the first start creates the database and demo data)
```

`Ctrl+C` stops it; `docker compose down -v` also deletes the database. The start-up log shows a Prisma warning about OpenSSL: it is harmless. If port 8080 is taken on your machine, change `"8080:8080"` in `docker-compose.yml` to, say, `"8090:8080"` and open http://localhost:8090.

**Without Docker** (Node.js 22 and PostgreSQL 16):

1. Create the database, for example in pgAdmin's Query Tool or `psql` as the `postgres` user:

   ```sql
   CREATE USER pci WITH PASSWORD 'pci_dev';
   CREATE DATABASE pci OWNER pci;
   ```

2. In the project folder (one command per line, so they also work in Windows PowerShell):

   ```bash
   npm install
   cp server/.env.example server/.env    # Windows: copy server\.env.example server\.env
   ```

3. Edit `server/.env`: set `JWT_SECRET` to a long random string, and change `DATABASE_URL` if your database user, password or name differ. The app and the Prisma CLI both read this file.

4. Create the tables, load the demo data, build and start:

   ```bash
   cd server
   npx prisma migrate deploy
   npx prisma generate
   npm run db:seed
   cd ..
   npm run build
   npm start                             # UI and API on http://localhost:8080
   ```

For development with hot reload, run `npm run dev -w server` and `npm run dev -w web` in two terminals and open http://localhost:5173.

Demo sign-ins (password `DemoPass2026!`, or `DEMO_PASSWORD` if set when seeding):

| Email | Role |
|---|---|
| merchant@barclays.demo | Merchant admin (Barclays) |
| analyst@barclays.demo | Merchant user (Barclays) |
| qsa@auditco.demo | Auditor (read only, Barclays) |
| admin@scopelight.demo | Platform admin (choose a merchant first) |

Re-seed from scratch: `cd server && npx tsx prisma/seed.ts --reset`. The seed creates 12 organisations named after Payments & Co's clients (Barclays, Vodafone, Sony Ericsson, Nokia, Motorola, Telefónica, Cisco, Thames Water, Vanquis Bank, Close Brothers, 1&1 Versatel, ABN AMRO), each with `merchant@<key>.demo` and `analyst@<key>.demo` logins (for example `merchant@vodafone.demo`). Everything inside them (people, MIDs, suppliers, banks, findings) is fictional.

## Test

```bash
npm run build && npm start                 # serves UI + API on :8080
npm run test:e2e                           # needs Chrome; set CHROME=/path/to/chrome if not /usr/bin/google-chrome
```

The smoke test signs in as each role and covers the dashboard, Ctrl+K search, creating, editing and resolving a risk, document upload, comments, the activity timeline, register search, CSV bulk upload, Excel export, bulk and single archive/restore, the audit trail, users, dark mode, auditor read-only access and the platform admin's organisation switch. It saves screenshots to `e2e/screenshots/`.

The sign-in endpoint allows 20 attempts per IP address every 15 minutes, so running the smoke test many times in a row will start returning "Too many requests" until the window passes or the server restarts.

## Deploy to Azure

`deploy/azure-deploy.sh` creates everything and ends by printing the app's address and the demo password. The first run takes about 15–20 minutes. It is safe to run again: it skips what already exists and carries on where an earlier run stopped.

**Option 1: Azure Cloud Shell, nothing to install.** This builds the image in Azure (ACR Tasks), which needs a pay-as-you-go subscription: free trial, student and other credit-based subscriptions block it. On a free account, upgrade first (portal: Subscriptions > your subscription > Upgrade subscription). You keep the remaining credit and the 12 months of free services.

1. Sign in at https://portal.azure.com, open Cloud Shell (the `>_` button at the top) and choose **Bash**.
2. Upload `scopelight-source.zip` (Manage files > Upload), then run:

   ```bash
   mkdir scopelight && cd scopelight && unzip ../scopelight-source.zip
   bash deploy/azure-deploy.sh
   ```

Cloud Shell closes after 20 minutes without typing and then deletes uploaded files. If that happens mid-run, upload the zip again and run the same commands.

**Option 2: your computer, with Docker Desktop running.** Works with any subscription, including the free trial, because the image is built on your computer. Install the [Azure CLI](https://aka.ms/installazurecli). On Windows run these in Git Bash (part of [Git for Windows](https://git-scm.com/download/win)); on macOS or Linux use Terminal. In the project folder:

```bash
az login
bash deploy/azure-deploy.sh
```

After a code change, `bash deploy/azure-deploy.sh update` builds and rolls out the new version.

Optional settings go in front of the command, for example `LOCATION=centralus bash deploy/azure-deploy.sh`: `LOCATION` (Azure region, default `eastus`), `DEMO_PASSWORD` (default: random, printed at the end) and `BUILD=local|acr` (default: `local` when Docker is running). If Azure says the region is restricted for your subscription, run it again with another `LOCATION`.

What it creates, in resource group `rg-scopelight`:

- Azure Database for PostgreSQL Flexible Server 16 (Burstable B1ms, 32 GB). The app connects over TLS and checks the server certificate.
- A storage account for uploaded documents.
- A Basic container registry for the image.
- A Container Apps environment and app (0.5 vCPU, 1 GiB) that scales to zero when idle, so the first request after a quiet spell takes 20–40 seconds.

The database address, sign-in signing key, storage key and demo password are kept as Container Apps secrets, not in the image. Migrations run when the container starts, and the demo merchant is loaded on the first start.

**Cost.** A new Azure account comes with $200 of credit for 30 days. If it moves to pay-as-you-go within those 30 days, the B1ms database (750 hours a month, 32 GB) and 5 GB of blob storage are free for 12 months, and Container Apps' monthly free grant (180,000 vCPU-seconds, 360,000 GiB-seconds, 2 million requests) covers a demo. That leaves the Basic registry at about $5 a month. Without free services, expect roughly $20–25 a month: about $12 for the database server, $4 for its storage and $5 for the registry. Prices vary by region; check the Azure pricing calculator. To stop all charges, delete everything: `az group delete -n rg-scopelight`.

**Useful commands**

```bash
az containerapp logs show -g rg-scopelight -n scopelight --follow          # app log
az containerapp update -g rg-scopelight -n scopelight --min-replicas 1     # before a live demo: no cold start (set back to 0 after)
az containerapp secret show -g rg-scopelight -n scopelight --secret-name demo-password --query value -o tsv   # demo password
az containerapp secret show -g rg-scopelight -n scopelight --secret-name db-url --query value -o tsv          # database connection string
```

To open the database in pgAdmin, first allow your IP address in the portal (the PostgreSQL server > Networking > Add current client IP address).

For production, also put the secrets in Key Vault, restrict the database to a private network, set `min-replicas 1` to avoid cold starts, and add Microsoft Entra ID sign-in with MFA.
