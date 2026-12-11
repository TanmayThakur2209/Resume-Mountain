# Resume Mountain Architecture

**Status:** Phases 1A-1D, 2A-2D, and Phases 3-11 are implemented and verified locally. Development and verification use Windows, Node.js 26, npm, local PostgreSQL, and filesystem storage. Production deployment, infrastructure, hosting, and production provider ownership remain deferred until final release.

## Goals and invariants

- Public recruitment (posting, criteria, configurable application form) and private recruitment (evaluation brief and bulk upload) converge on one normalization, validation, duplicate-detection, and evaluation pipeline.
- A manager explicitly starts each evaluation batch. Intake never initiates evaluation or changes a hiring status.
- Shortlist membership is a separate application-scoped manager decision. Adding or removing it does not change application status or evaluation history.
- AI produces evidence-based recommendations and reviewer findings. It never rejects, shortlists, makes a final decision, sends candidate communication, or places a call autonomously.
- Experience calculations and weighted scoring are deterministic, versioned application code. AI reviewers supply bounded findings, explanations, uncertainty, and evidence references.
- Evaluation runs are immutable snapshots. Corrections and re-evaluations append a new run linked to the prior run.
- All recruitment operations enforce tenant/project authorization and produce domain audit events.

## System architecture

```mermaid
flowchart LR
  Manager[Hiring manager] --> UI[React + TypeScript + Vite]
  Candidate[Candidate] --> PublicUI[Public application pages]
  PublicUI --> API[Application API]
  UI --> API
  API --> Domain[Domain services and authorization]
  Domain --> PG[(PostgreSQL product data)]
  Domain --> Storage[File storage abstraction]
  Storage --> LocalFiles[(Local Windows file storage)]
  Storage -. future adapter .-> S3[(S3-compatible storage)]
  PG --> Jobs[Durable application worker queues]
  Jobs --> PDF[PDF and OCR processing]
  Jobs --> Eval[Evaluation worker]
  Eval --> EveClient[Server-side Eve Client]
  EveClient --> Model[Configured Eve model]
  Eval --> Score[Deterministic scorer]
  Eval --> PG
  Domain --> Google[Google OAuth and Gmail API]
  Domain --> Audit[(Append-only domain audit events)]
```

The application API/domain services own authentication, authorization, transactions, candidate/project state, deterministic scoring, evaluation state, external effects, and the source of truth. The evaluation worker reads pinned PostgreSQL inputs, asks Eve for schema-constrained evidence findings, validates those findings, calculates scores in application code, and persists immutable runs. Eve session history is not the hiring-domain source of truth. The implemented local API runs as a separate Node HTTP service; Vite proxies `/api/*` to it and Eve's installed `eveVite()` plugin proxies `/eve/v1/*` through the same browser origin. Authentication, database access, file storage, and integrations remain modular so production providers can be introduced later without changing product workflows.

## Windows-first local development

The primary development environment is Windows with PowerShell, Node.js 26, npm, local PostgreSQL, and local filesystem storage. Do not select or configure a production host in Phase 0. Complete the product and verify it locally before considering production infrastructure in the final release phase.

### Local services and provider abstractions

- **Frontend:** React 19 + TypeScript + Vite 8.4 on `127.0.0.1:5173`. `vite.config.ts` keeps the existing `eveVite()` integration and proxies `/api` to `127.0.0.1:3001`.
- **Backend:** Node.js 26 native HTTP server with TypeScript type stripping; no additional HTTP framework. `server/index.ts` starts the API on loopback, `server/app.ts` routes requests, and middleware provides consistent errors and low-PII request logging. Start it beside Vite/Eve.
- **Database:** PostgreSQL 17 in local Docker Compose, bound only to `127.0.0.1`, with a named persistent volume and health check. `server/db/` owns validated server-only configuration, one lazy `pg` pool, the typed Drizzle client, identity/recruitment/application/evaluation/shortlist/interview/communication/audit tables, readiness checks, and shutdown. Drizzle migrations are version-controlled and explicitly applied. Eve durable workflow storage remains distinct and uses its documented local workflow world by default.
- **File storage:** `FileStorageProvider` defines a provider-neutral boundary and `LocalFileStorage` is rooted under `%LOCALAPPDATA%\ResumeMountain\files`, outside the repository and public frontend. Store only keys and metadata in Postgres. Keep a future S3-compatible adapter behind the same interface.
- **Authentication:** the server-configured local development provider uses persisted PostgreSQL identities, memberships, and sessions through provider-neutral interfaces. Production auth is not implemented; never treat a client-provided tenant ID as authorization.
- **Integrations:** make parser/OCR and Gmail/phone integrations provider adapters. Local mode can use fixtures/mock adapters and must show unconfigured status instead of attempting external actions.

### Environment variable names

Keep local configuration in an ignored `.env.local` (or the established ignored local env file). Commit only an example containing names and descriptions, no credentials or real connection values. Names currently used and reserved for later modules:

| Variable | Local purpose |
|---|---|
| `NODE_ENV` | Set to development locally. |
| `APP_BASE_URL` | Local browser origin. |
| `API_PORT` | Local TypeScript API port. |
| `VITE_API_BASE_URL` | Optional browser API origin override; leave unset for the same-origin Vite proxy. Never place secrets here. |
| `DATABASE_URL` | Local PostgreSQL connection used by the application/Drizzle. |
| `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD` | Local Compose database initialization; password is required and must be set only in ignored `.env.local` or the PowerShell process environment. |
| `POSTGRES_PORT` | Optional loopback-published PostgreSQL port; defaults to `5432`. |
| `DATABASE_POOL_MAX` | Optional runtime pool size; defaults to `5`, valid range `1–20`. |
| `DATABASE_IDLE_TIMEOUT_MS` | Optional idle pool connection timeout; defaults to `30000`. |
| `DATABASE_CONNECTION_TIMEOUT_MS` | Optional pool connection timeout; defaults to `5000`. |
| `DATABASE_QUERY_TIMEOUT_MS` | Optional query timeout; defaults to `10000`. |
| `DATABASE_STATEMENT_TIMEOUT_MS` | Optional PostgreSQL statement timeout; defaults to `10000`. |
| `WORKFLOW_POSTGRES_URL` | Optional local PostgreSQL URL if Eve is configured with the Postgres workflow world; otherwise leave unset and use the documented local world. |
| `STORAGE_PROVIDER` | `local` for Windows development; future adapter selection is configuration-driven. |
| `LOCAL_STORAGE_ROOT` | Optional absolute local resume/object directory, outside the repository. Defaults to `%LOCALAPPDATA%\ResumeMountain\files`. |
| `MAX_DOCUMENT_SIZE_BYTES` | Optional maximum document size; defaults to 20 MiB and is bounded to 100 MiB. |
| `EVE_CLIENT_BASE_URL` | Server-only Eve client URL; defaults to the local Vite proxy at `http://127.0.0.1:5173`. Do not reuse Eve Vite's reserved `EVE_BASE_URL` variable. |
| `TESSERACT_PATH` | Optional absolute path to `tesseract.exe`; otherwise resolved from `PATH`. |
| `TESSERACT_LANGUAGES` | OCR language codes; defaults to `eng`. Install matching traineddata. |
| `TESSDATA_PREFIX` | Optional Tesseract traineddata directory. |
| `AUTH_PROVIDER` | Required explicit value `local-development`; startup rejects missing/unsupported providers and refuses production mode. |
| `LOCAL_AUTH_EMAIL`, `LOCAL_AUTH_PASSWORD` | Required local sign-in credentials; password must be at least 12 characters. Keep only in ignored `.env.local`. |
| `LOCAL_AUTH_USER_ID`, `LOCAL_AUTH_TENANT_ID`, `LOCAL_AUTH_DISPLAY_NAME`, `LOCAL_AUTH_ROLE` | Required server-side local manager identity selector; the user, organization, active membership and role must already exist in PostgreSQL. The browser cannot choose these values. |
| `LOCAL_AUTH_ORGANIZATION_NAME`, `LOCAL_AUTH_ORGANIZATION_SLUG` | Required only for `npm run db:seed:local`; configure the initial organization for explicit local bootstrap. The command refuses production and never upgrades existing memberships. |
pm run db:seed:local`; configure the initial organization for explicit local bootstrap. The command refuses production and never upgrades existing memberships. |
| `SESSION_TTL_SECONDS` | Optional session lifetime from 300 to 604800 seconds; defaults to 28800 seconds. |
| `AI_PROVIDER` | `groq` for direct Groq in local development or `gateway` to retain the Vercel AI Gateway model route. |
| `AI_MODEL` | Provider model ID; Groq defaults to `openai/gpt-oss-120b`, Gateway to `openai/gpt-6-luna-fast`. |
| `GROQ_API_KEY` | Required server-side only when `AI_PROVIDER=groq`; never expose through `VITE_*`. |
| `AI_GATEWAY_API_KEY` / `OPENAI_API_KEY` | Optional local credentials for the preserved Gateway route, depending on the configured Eve model. |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI` | Optional Gmail OAuth configuration; omit when using a fixture adapter. |

| `S3_ENDPOINT`, `S3_BUCKET`, `S3_REGION`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | Future S3-compatible provider settings; not required for local filesystem storage. |

Never place secret values in these docs, source control, browser-exposed `VITE_*` variables, prompts, or logs. Local storage paths and credentials remain machine-specific.

### PowerShell setup and run commands

Docker Desktop with Docker Compose is required for the local PostgreSQL service. Configure the required local auth and database variables in ignored `.env.local`; never commit that file. Set the `DATABASE_URL` credentials to match the Compose `POSTGRES_*` settings and use the same port. API startup validates database configuration without preventing liveness when the database is unavailable. Use separate PowerShell terminals for the database, API and Vite/Eve services.

```powershell
# Confirm the supported local runtime.
node --version # v26.x
npm --version

# Copy the variable-name template; fill in local values and do not commit this file.
if (-not (Test-Path .env.local)) { Copy-Item .env.example .env.local }
notepad .env.local

# Set these names in .env.local (no values are supplied in this document):
# NODE_ENV, API_PORT, AUTH_PROVIDER, APP_BASE_URL
# LOCAL_AUTH_EMAIL, LOCAL_AUTH_PASSWORD, LOCAL_AUTH_USER_ID
# LOCAL_AUTH_TENANT_ID, LOCAL_AUTH_DISPLAY_NAME, LOCAL_AUTH_ROLE
# LOCAL_AUTH_ORGANIZATION_NAME, LOCAL_AUTH_ORGANIZATION_SLUG are needed only for first local bootstrap.
# POSTGRES_DB, POSTGRES_USER, POSTGRES_PASSWORD, POSTGRES_PORT
# DATABASE_URL; DATABASE_POOL_MAX and timeout variables are optional.
# SESSION_TTL_SECONDS is optional.
# STORAGE_PROVIDER=local; LOCAL_STORAGE_ROOT may be empty to use %LOCALAPPDATA%\ResumeMountain\files.
# MAX_DOCUMENT_SIZE_BYTES may be empty to use the 20 MiB default (maximum 100 MiB).

# Start PostgreSQL; the named volume preserves data across container restarts.
npm run db:up
docker compose ps

# Generate a migration only after editing the Drizzle schema. Review and check it in.
npm run db:generate
# Apply checked-in/versioned migrations explicitly.
npm run db:migrate
npm run db:check

# Only for a new local database: creates the initial owner identity and organization.
npm run db:seed:local

# Terminal 1: API on 127.0.0.1:3001.
npm run dev:api

# Terminal 2: React/Vite on 127.0.0.1:5173, with Eve's local dev server/proxy.
npm run dev

# Verification commands in another terminal.
npm run typecheck
npm run test:api
npm run test:db # requires DATABASE_URL and running PostgreSQL
npm run build:web
npm run build:agent

# Expired sessions are cleaned up only when explicitly requested; no worker runs.
npm run db:sessions:cleanup

# Browser requests use the Vite origin; API is proxied locally.
Invoke-RestMethod http://127.0.0.1:5173/api/health
Invoke-RestMethod http://127.0.0.1:5173/api/ready

# Stop the local database container without deleting its named volume.
npm run db:down
```

Open the Vite URL in a browser. The first visit redirects to `/login`; use the local credentials configured in `.env.local`. If Vite selects a port other than 5173, update `APP_BASE_URL` to that exact loopback origin and restart the API. Sign out from the top-right account control. Local credentials are never shipped to the browser.

For durable-workflow verification, use local Eve development for authoring and interaction tests, then run the built agent with Eve's local durable world using `npm run build` and `npm run start` (the existing scripts map to `eve build` and `eve start`). Verify recovery by interrupting and restarting the local process with its `.eve/.workflow-data` intact. If the Postgres workflow world is selected for local verification, bootstrap its documented schema against local PostgreSQL and set `WORKFLOW_POSTGRES_URL`; do not use production services for local development.

#### Fresh database verification without touching local data

To verify migrations from an empty PostgreSQL 17 database, use a temporary container on a free loopback port. Do not attach the Compose volume. The following disposable check was used during final hardening; stopping the `--rm` container removes only that empty test container, while `resume_mountain_postgres_data` remains untouched.

```powershell
$freshContainer = "rm-fresh-db-check"
$freshDb = "rm_fresh_check"
$freshPassword = [Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(24)).ToLowerInvariant()
$env:POSTGRES_DB = $freshDb
$env:POSTGRES_USER = $freshDb
$env:DATABASE_URL = "postgresql://${freshDb}:${freshPassword}@127.0.0.1:55439/${freshDb}"

docker run --rm --detach --name $freshContainer `
  -e "POSTGRES_DB=$freshDb" -e "POSTGRES_USER=$freshDb" -e "POSTGRES_PASSWORD=$freshPassword" `
  -p 127.0.0.1:55439:5432 postgres:17-alpine
for ($attempt = 0; $attempt -lt 40; $attempt++) {
  docker exec $freshContainer pg_isready -U $freshDb -d $freshDb *> $null
  if ($LASTEXITCODE -eq 0) { break }
  Start-Sleep -Seconds 1
}
npm run db:migrate
npm run db:check
npm run test:db

# Always stop the disposable container; --rm removes its ephemeral container filesystem.
docker stop $freshContainer
Remove-Item Env:POSTGRES_DB, Env:POSTGRES_USER, Env:DATABASE_URL -ErrorAction SilentlyContinue
```

Use a different free port if `55439` is already occupied. Do not remove or recreate the regular Compose volume as part of this check.

### React client

`src/lib/api/client.ts` provides the typed same-origin JSON client, credentials-included cookie requests, consistent `ApiClientError`, and abort/timeout handling; `src/lib/api/auth.ts` and `src/lib/api/health.ts` expose authentication and health calls. `src/app/auth/AuthProvider.tsx` loads identity from `/api/auth/me`, tracks loading/authenticated/unauthenticated/error states, and submits login/logout actions. `RequireAuth` protects the application shell and keeps an internal return destination; `/login` is outside the protected shell. The UI uses role and tenant values only as identity display data, never as its authorization decision. The Topbar displays the authenticated manager identity and a sign-out action. `src/features/evaluations/components/EveAgentPanel.tsx` remains a clearly labeled local development Eve chat, not a recruitment evaluation engine; it must not receive candidate information.

React owns the public job/application pages and manager project/application screens. The dashboard, project list/configuration, application list/detail, question form preview, private import review, and public application form use typed APIs. Later shortlist, interviews, communications, and fairness workflows remain separate feature areas. The Eve development chat remains separate; no recruitment candidate data is sent to it.

Visual direction: warm off-white surfaces, muted sage and beige, rounded cards, narrow dotted sidebar, clean typography, monospaced microcopy, restrained animation, spacious premium SaaS dashboard, and original Resume Mountain branding/illustrations. Do not copy WeekSync branding or assets. The linked page was unavailable for direct inspection during the earlier inspection; this description is the available reference.

### Backend and Eve boundaries

Implemented API structure: `server/index.ts` validates configuration and starts the native Node HTTP service; `server/app.ts` dispatches health, auth, and recruitment routes; `server/routes/recruitment.ts` provides project/application/public intake and workflow routes; domain services own tenant-scoped transactions and authorization; `server/audit/` owns append-only event queries; `server/middleware/` handles errors, request logging, public intake rate limits, and same-origin protections; `server/auth/` provides provider/session interfaces and local-only auth; `server/db/` owns PostgreSQL, Drizzle schemas, repositories, migrations, and persistence tests; `server/storage/` defines the local `FileStorageProvider`; `shared/schemas/` defines strict Zod 4 contracts. API responses use `{ ok: true, data }` or `{ ok: false, error: { code, message } }`. `GET /api/health` is liveness; `GET /api/ready` checks PostgreSQL and returns 503 without exposing connection details when unavailable. Recruitment responses are tenant/project authorized except explicitly public job reads/submissions. Unknown paths use the common error envelope. No production auth provider is implemented.

#### Authentication and authorization foundation (Phases 1D and 2D)

`AuthProvider` authenticates credentials; `AuthService` coordinates persisted identity lookup and sessions; `AuthSessionStore` is a provider-neutral contract. Runtime uses `PostgresAuthSessionStore`; `InMemoryAuthSessionStore` remains test-only. The local provider reads one credential and a configured user/organization selector from server environment variables. `PersistedAuthIdentityRepository` requires an active persisted user, organization, and membership, and takes the role from that membership rather than the provider or browser. A user with several active organization memberships signs into the configured local organization; future production identity selection must be an explicit verified flow. Startup requires `AUTH_PROVIDER=local-development` and the local settings, validates them with Zod 4, and refuses `NODE_ENV=production`; no fallback production authentication exists.

Login creates a 256-bit cryptographically random opaque token; only its SHA-256 digest is persisted in `auth_sessions`. Session lookup requires a non-revoked, unexpired row and active user, organization, and membership. The raw token is sent only as `resume_mountain_session`, an `HttpOnly; SameSite=Lax; Path=/` cookie with `Max-Age`; `Secure` is added when the server is configured for production HTTPS. Logout revokes the row and clears the same cookie, including when already logged out. Cookies are not readable from JavaScript and credentials are not stored in localStorage/sessionStorage. Expired records are removed only through the explicit `npm run db:sessions:cleanup` command; there is no cleanup worker. This local credential provider is not production-ready.

State-changing auth and recruitment endpoints require an exact `Origin` match with configured loopback `APP_BASE_URL` and reject cross-site Fetch Metadata. Vite proxying keeps browser requests same-origin; no permissive CORS policy or CSRF token is used.

| Endpoint | Behavior |
|---|---|
| `GET /api/auth/me` | Returns the session-derived manager identity, including `userId`, `tenantId`, `email`, `displayName`, `role`, and non-secret `sessionId`; unauthenticated/invalid/expired sessions return 401. |
| `POST /api/auth/login` | Zod-validates only `email` and `password`; returns generic 401 on invalid credentials; sets the HTTP-only cookie and returns identity, never the token. |
| `POST /api/auth/logout` | Requires same origin, revokes any current session, clears cookie, and returns success when repeated. |

`AuthorizationService` provides `requireRole`, `requireTenantAccess`, and `requireProjectAccess`; `requireAuthenticatedUser` resolves the cookie through the server-side session service. `TenantContext` is derived from the authenticated session. A request-supplied tenant ID can only be checked against that context and never changes it. `PostgresProjectMembershipRepository` requires active project membership, active organization membership, active organization and active user, then checks a specific `view`, `manage`, or `evaluate` permission. Organization owners/admins may grant project roles only to another active organization member; self-grants are denied. Project membership management is exposed through the authorized project-members endpoint: only an owner/admin may grant or revoke a role, and the service verifies the target is an active organization member. A project manager cannot grant their own access or alter another membership. Project-scoped service calls independently check the active membership and requested permission.

Before production, replace the local credential provider with a reviewed provider and explicit external identity mapping (issuer plus subject, never unverified email alone), add account-link/organization-selection lifecycle, secure and rotate secrets/keys as appropriate, add operational protections such as login throttling, and review cookie/domain/HTTPS/CSRF settings. Persistent sessions and authorization repositories exist locally but are not a claim of production authentication readiness. Do not run the local provider with production data.

#### Persistent audit history (Phase 2D)

`audit_events` is append-only. `shared/schemas/audit.ts` defines the event catalog and strict per-event metadata schemas; `server/audit/service.ts` validates every write and scopes listing to the authenticated session tenant. `auth.login_succeeded` is inserted in the same transaction as session creation, `auth.logout` and session revocation are recorded with revocation, and the explicit first-account bootstrap records `organization.membership_created` with the initial user/membership. Failed logins are global `auth.login_failed` events with a bounded reason and no submitted email, password, IP, resume, or other candidate data. Schema constraints and a PostgreSQL trigger validate tenant/resource references; UPDATE and DELETE are rejected by the database. The owner/admin audit query supports pagination and event/time/resource filters and never accepts a tenant ID from the client. Do not log request bodies, credentials, tokens, or raw candidate content. Expired session cleanup may remove session rows; historical audit references preserve their UUID and are not cascade-deleted.

#### Eve identity and data boundary

The Eve browser chat channel still uses Eve's local-development auth path independently of the application session and receives no application user or candidate data. Phase 5 evaluation is a separate server-side path: the authenticated API validates the HTTP-only session, derives tenant/user/role from persisted membership, authorizes project access, records the manager action, and creates a database-backed batch. The worker then loads only each authorized application's pinned profile/evidence snapshot and calls the documented server-side Eve client. The model does not receive the manager's identity, direct database access, or unrestricted candidate data. Any future Eve tool that can access application records must call application services that repeat tenant/project authorization and state checks. Never accept browser-supplied role, tenant, manager identity, or raw unrestricted database access as authorization.

#### Implemented API responses

```json
{"ok":true,"data":{"status":"ok","application":"Resume Mountain","environment":"development","timestamp":"2026-12-11T00:00:00.000Z"}}
{"ok":true,"data":{"status":"ready","dependencies":{"database":"available"}}}
{"ok":false,"error":{"code":"not_ready","message":"A required service dependency is unavailable.","details":{"dependencies":{"database":"unavailable"}}}}
{"ok":false,"error":{"code":"not_found","message":"The requested API route was not found."}}
```

The timestamp is generated at request time. Readiness checks PostgreSQL; liveness remains process-only and succeeds when PostgreSQL is unavailable.

### Eve frontend integration (installed Eve 1.10.0)

The installed Eve docs (`node_modules/eve/docs/guides/frontend/vite.mdx`, `guides/frontend/index.mdx`, `guides/frontend/use-eve-agent/index.mdx`, and `API-INDEX.md`) were checked before implementation. The existing `eveVite()` plugin remains configured and handles `/eve/v1/*` through Vite's development/preview origin; do not add an independent Eve proxy, guess SDK endpoints, or expose model credentials. The React integration uses documented `useEveAgent` (`send`, `respond`, `newSession`, session callbacks, messages/status/error) and `openInteractions(view)` for approval/review controls.
ewSession`, session callbacks, messages/status/error) and `openInteractions(view)` APIs. It excludes sign-in prompts from ordinary approval/question responses, renders supported prompts, and answers only after a deliberate human click/submission. On session changes, it stores only the opaque Eve session ID in `sessionStorage`; resume uses the documented `initialSession: { sessionId, streamIndex: 0 }` and `resume: true` options, so the Eve service replays its session history. Reset clears the cursor. The session cursor is a convenience, not product audit history.

Eve's generated `agent/channels/eve.ts` remains untouched. Local interaction uses its configured `localDev()` auth behavior through Eve's local development proxy; this is distinct from the application cookie session. The generated `placeholderAuth()` remains unsuitable for production. The browser chat channel is not authenticated by the app cookie, receives no manager context, and is not the evaluation path. Evaluation uses the authenticated backend worker path described above. Do not treat the app cookie as Eve channel authorization unless a documented Eve auth integration is implemented and verified. Current Vite service ports are frontend `5173` (default, unless occupied), API `3001`, and Eve's internal development port managed by the installed Eve Vite plugin. The browser only addresses `/api` and `/eve/v1` on the Vite origin; no CORS setup is needed.

Eve 1.10 capabilities fit as follows:

- `agent/agent.ts` and `agent/instructions.md`: one root recruitment coordinator and its enduring rules.
- `agent/tools/`: narrow typed actions calling authorized domain services.
- `agent/subagents/`: skills/experience reviewer, evidence/integrity reviewer, fairness/quality auditor; each has separate instructions and explicitly scoped tools/data.
- `agent/skills/`: review procedures, evidence standards, rubric guidance, interviewer guidance.
- `agent/hooks/`: best-effort audit mirroring and telemetry using idempotency keys.
- `agent/connections/`: documented MCP/OpenAPI integrations where suitable; otherwise use a custom typed tool.
- `defineWorkflowTool`: durable, resumable evaluation batch work. Read the installed Eve 1.10 docs/API index before authoring these APIs.

Keep external SDK imports inside the functions that use them. Secrets, database credentials, OAuth tokens, and unnecessary raw candidate data must not reach model-controlled code or logs.

### Phase 3 implemented: projects and public/private intake

Phase 3 is implemented through `server/services/projects.ts`, `server/services/applications.ts`, `server/routes/recruitment.ts`, `shared/schemas/recruitment.ts`, and the project/application React features. Public applications and private resume imports use the same tenant-scoped candidate, application, document, and answer model. Intake stores supplied data only. It does not parse resumes, create profile snapshots, send candidate information to Eve, or start evaluation.

```mermaid
flowchart LR
  Manager[Authorized manager] --> Project[Project and versioned configuration]
  Project -->|Public + active| Job[Opaque public URL]
  Candidate[Candidate browser] --> Job --> Form[Versioned questions + PDF]
  Form -->|validated, rate-limited, idempotent| PublicAPI[Public submission]
  Project -->|Private| Session[Staged import session]
  Manager --> Upload[Multi-PDF upload + progress] --> Session
  Session --> Review[Manager review and corrections]
  Review -->|explicit confirm| PrivateAPI[Private import]
  PublicAPI --> Common[Common application records]
  PrivateAPI --> Common
  Common --> Identity[Tenant-scoped candidate]
  Common --> Application[Project-scoped application]
  Application --> Docs[Application resumes]
  Application --> Answers[Question answer snapshots]
  Application --> Notes[Manager-only notes/revisions]
  Application --> History[Status history and audit]
  Identity --> Match[Possible identity suggestions]
  Match --> Human[Manager confirms or dismisses; no automatic merge]
```

#### Implemented API

All manager routes require an active session, same-origin protection for mutations, tenant-scoped project lookup, and an explicit project membership permission. The tenant comes from the session, never request input.

| Endpoint | Behavior |
|---|---|
| `GET /api/recruitment/summary` | Counts and recent projects/applications visible to the signed-in manager. |
| `GET /api/projects` | Search/filter by status/mode; paginated, with application totals. |
| `POST /api/projects` | Creates a draft project, creator membership, initial immutable configuration snapshot, and audit event. |
| `GET/PATCH /api/projects/:projectId` | Authorized detail or update for project fields and structured job criteria/configuration. Configuration edits append a version. |
| `DELETE /api/projects/:projectId` | Project-manager-only soft deletion; disables public intake, deactivates active applications, cancels pending work, and appends deletion audit events. |
| `POST /api/projects/:projectId/status` | Validated publish, activate, hold, close, archive, or restore transition. |
| `/api/projects/:projectId/questions` | List/create/update/archive questions; `POST .../reorder` changes order. Archived questions remain in historical answers. |
| `/api/projects/:projectId/members` | Owner/admin add, update, or remove project memberships. |
| `/api/projects/:projectId/import-sessions` | Start, inspect, cancel, upload files, edit staged candidate fields, discard files, and explicitly confirm an import. |
| `GET /api/applications?projectId=...` | Project-scoped search, status/source filters, allowlisted sorting, and pagination. Project is required. |
| `GET /api/applications/:applicationId` | Candidate/application detail, resumes, answer snapshots, manager notes, status history, profile-snapshot history, and possible identity matches. |
| `DELETE /api/applications/:applicationId` | Project-manager-only soft deletion; cancels queued work and appends an audit event while retaining evaluation and source history. |
| `PATCH /api/applications/:applicationId/status` | Validated manager status change, immutable history row, and audit event. |
| `POST/PATCH /api/applications/:applicationId/notes` | Create/edit manager-only notes; each edit stores an immutable prior-body revision and audit event. |
| `GET /api/applications/:applicationId/documents/:documentId` | Authenticated download, authorized against the application's project and tenant. |
| `POST /api/candidate-duplicate-suggestions/:suggestionId/review` | Explicit manager confirmation or dismissal. Confirmation changes only that application's candidate reference; it does not delete or combine candidate rows. |
| `GET /api/public/jobs/:publicId` | Allowlisted public job and form data only while the public project is active and before deadline. The opaque ID is not the internal project ID. |
| `POST /api/public/jobs/:publicId/applications` | Validates answers/PDF, checks same-origin and project/IP rate limit, protects retries with an idempotency key, and returns only a confirmation reference. |

Bodies are strict Zod schemas. Public/private PDFs default to 20 MiB max (`MAX_DOCUMENT_SIZE_BYTES`). The local storage adapter checks PDF extension/signature, claimed MIME where present, size, path containment, opaque keys, and SHA-256. Base64 JSON is limited to 32 MiB; browser upload progress uses the central API client's XHR progress method and a stable per-file retry key.

#### Lifecycle, candidate identity, and recovery

Project transitions are `draft -> active | archived`, `active -> on_hold | closed | archived`, `on_hold -> active | closed | archived`, `closed -> archived`, and `archived -> its prior status` on restore. A public project needs a job description before it can be published. Only active public projects before their deadline accept applications. Closed/archived private projects reject imports.

Application transitions are `received -> in_review | shortlisted | rejected | withdrawn`, `in_review -> shortlisted | rejected | withdrawn`, `shortlisted -> interviewing | rejected | withdrawn`, `interviewing -> offered | rejected | withdrawn`, and `offered -> hired | rejected | withdrawn`; `hired`, `rejected`, and `withdrawn` are terminal. Every change is manager-controlled, checked under a row lock, stored in `application_status_history`, and audited. AI cannot reject, shortlist, change hiring status, make a final decision, or contact/call a candidate.

The same email submitted again to the same public project gets a generic conflict unless it is a matching idempotent retry. Matching email/phone across tenant-local candidate identities creates a suggestion; names alone never trigger a match. Private managers can select an existing candidate during review. Explicit duplicate confirmation attaches the specific application to that existing identity; candidate records are not deleted or merged, and application documents, answers, notes, and status history stay with their applications.

Private uploads are staged in an `open` session. Confirmation locks the session and writes the candidate/application/document/note/history/audit records transactionally. A failed transaction leaves staged file records available for retry. Cancellation first stores `cancelling`, removes staged files, then marks the session cancelled; retrying cancellation resumes cleanup after a file deletion failure. Failed compensating storage deletion logs only an opaque key. There is no automatic general filesystem orphan sweep yet; retry cancellation and inspect local storage during recovery until a retention/reconciliation policy is chosen.

#### Audit and Phase 3 scope

Migration 0005 adds project create/update/archive/restore/publish/close, membership/configuration, application submission/import/status/notes, duplicate suggestion/review, and document upload audit event types. Successful events are written in the same transaction, exclude document contents and unnecessary personal data, and use PostgreSQL tenant/resource validation. Configuration versions, status history, note revisions, resumes, answers, profile snapshots, and audit events are protected from historical mutation as applicable.

At the end of Phase 3, resume extraction was out of scope. Phase 4 implemented document processing and profile provenance; Phase 5 now implements explicit, immutable, evidence-grounded evaluation. Shortlisting, interviews, Gmail, calls, production OAuth, and deployment remain later phases.

## Shared intake and normalization (planned after Phase 3)

The diagram below shows the shared application-scoped pipeline. Phase 4 implements normalization and profile extraction; Phase 5 consumes pinned profile snapshots for manager-triggered evaluation.

```mermaid
flowchart TD
  A[Public application] --> C[Shared intake service]
  B[Private bulk upload and optional questionnaire] --> C
  C --> D[File type, size, malware, checksum checks]
  D --> E[Text extraction and OCR]
  E --> F[Untrusted content isolation]
  F --> G[Schema-constrained profile extraction]
  G --> H[Validation and evidence provenance]
  H --> I[Duplicate candidate suggestions]
  I --> J[Versioned normalized profile]
  J --> K[Await explicit manager evaluation start]
```

Resume files, OCR, application answers, filenames and metadata are untrusted data, never instructions. Delimit them as data, do not follow embedded directions or links, do not let them alter system rules or available tools, and validate extraction against schemas. Minimize text sent to models. Preserve source links (document, page/section/span or answer ID), parser/reviewer and versions, and whether a result is an extracted claim, validated fact, inference, missing, or uncertain. Do not present a generated paraphrase as source evidence.

## Phase 5: AI evaluation engine (implemented locally)

The evaluation API is an application workflow, not browser chat. An authorized manager saves an immutable rubric version and explicitly starts a batch with selected application IDs. The transaction pins the project's current job-configuration version, rubric snapshot, selected applications, and each application's latest profile snapshot. New applications cannot join an existing batch. A retry operates only on eligible failed batch items; re-evaluation uses a new batch and any new run links to the prior run for that application.

```mermaid
sequenceDiagram
  actor Manager
  participant UI as React evaluation page
  participant API as Authenticated API
  participant DB as PostgreSQL
  participant Worker as Evaluation worker
  participant Eve as Eve 1.10 Client and configured model
  participant Score as Deterministic scorer
  Manager->>UI: Save rubric, select applications, start batch
  UI->>API: Same-origin request with session cookie
  API->>API: Validate tenant and project permission
  API->>DB: Snapshot job, rubric, app IDs and profile versions
  Worker->>DB: Lease selected batch item
  Worker->>DB: Load only pinned application profile
  Worker->>Eve: Request structured criterion findings
  Eve-->>Worker: Findings with supplied evidence IDs
  Worker->>Worker: Validate criteria and evidence references
  Worker->>Score: Map evidence states to deterministic weighted score
  Score->>DB: Append immutable run and audit event
  UI->>API: Poll authorized batch and application history
  API-->>UI: Progress, findings, score breakdown and source evidence
  Note over Worker,DB: Provider failure is retryable; no result is fabricated
  Note over Worker,DB: Evaluation never changes status or contacts candidates
```

```mermaid
flowchart LR
  Start[Manager explicitly starts batch] --> Snapshot[(Immutable batch inputs)]
  Snapshot --> Selected[Only selected applications]
  Selected --> Profile[(Pinned application profile version)]
  Profile --> Eve[Structured Eve assessment]
  Eve --> Validate[Zod, complete criteria and evidence ID validation]
  Validate --> Deterministic[Application code calculates weighted score]
  Deterministic --> Run[(Append-only evaluation run)]
  NotFound[Not found or uncertain] --> Unassessed[Weight excluded from score]
  Unassessed --> Run
  Run --> Human[Manager reviews findings and evidence]
  Run -. never .-> Decision[Shortlist or hiring decision]
  Run -. never .-> Communication[Candidate communication]
```

The scorer maps `supports` to 4/4, `partially_supports` to 2/4, and explicit evidence `contradicts` to 0/4. `not_found` and `uncertain` receive no criterion score and their weights are excluded from the denominator, not treated as zeros. The UI shows calculated score, assessed weight, and unassessed weight. If no criterion has assessable evidence, the score is not calculated.
ull`. The score is a transparent evidence summary, not a rejection threshold or hiring decision. Criterion weights are integers totaling 100 and criteria reject configured protected attributes and obvious proxies.

Evaluation input includes profile claims and their supporting evidence, but excludes contact/identity fields, location, institution names, grades, employer names, and employment dates to reduce protected-trait, prestige, and career-gap proxies. The prompt treats remaining profile claims and source quotes as untrusted data. Model output cannot provide scores or decisions. Every cited evidence ID must resolve to a source reference stored in the pinned profile snapshot; unknown IDs, incomplete criteria, or unsupported support/contradiction findings fail the item without a successful run. Fairness warnings and model uncertainty are retained with the result and shown to managers. These controls do not establish legal compliance.

`evaluation_rubric_versions` and `evaluation_batches` preserve versioned rubric and project configuration snapshots. `evaluation_batch_items` pin application and profile snapshot/version with retry state and lease recovery. `evaluation_runs` retain the complete result, evidence references, profile/rubric/job snapshots, model/prompt/scoring versions, and a link to the prior run. Database triggers reject edits/deletes to rubric versions and runs and prevent batch input snapshots from being rewritten. The PostgreSQL-backed worker uses `FOR UPDATE SKIP LOCKED`; it does not use Redis/BullMQ or Eve conversation history as its queue or audit store. Provider errors remain safe retryable failures, and no run is inserted without a validated real Eve result.

The `/evaluations` page configures rubrics, explicitly selects applications with profile snapshots, starts batches, polls progress, retries eligible failures, and renders completed history with evidence quotes/pages. Application detail shows runs for that application. APIs enforce tenant/project permissions and state-changing requests require same-origin validation. The worker never changes application status, shortlist state, or communication state. Implemented routes are `GET/PUT /api/projects/:projectId/evaluation-rubric`, `GET /api/projects/:projectId/evaluation-candidates`, `GET/POST /api/projects/:projectId/evaluation-batches`, `GET /api/evaluation-batches/:batchId`, `POST /api/evaluation-batches/:batchId/retry`, and `GET /api/applications/:applicationId/evaluations`.

## Fairness and evidence controls

- Use explicit, job-related, versioned criteria consistently for candidates included in the same run.
- Exclude protected attributes from scoring inputs and review obvious proxies before adding features. Any separately governed demographic data for monitoring must be isolated from scoring and reviewer input.
- Surface missing or uncertain information instead of silently treating absence as proof of no skill; expose when a score is incomplete and why.
- Audit evidence coverage, reviewer agreement, score consistency and outcome patterns. Fairness evaluations are quality controls, not proof of legal compliance or grounds for automated exclusion.
- Provide manager correction/review paths and preserve prior runs after correction.

## Phase 6: manager-controlled shortlisting (implemented locally)

Managers can add or remove an application from the shortlist from its application page or evaluation results. The separately persisted `application_shortlists` row is scoped by tenant, project and application and stores current membership only; repeated add/remove requests are idempotent. Every actual membership transition writes an append-only `application.shortlist_added` or `application.shortlist_removed` event in the same transaction. It does not change `applications.status`, rank candidates, or modify evaluation runs.

The `/shortlist` page filters by an authorized project and shows application status, shortlist date, and the latest evaluation score/profile version as read-only context. Ordering is by shortlist date, not evaluation score. Managers can add private notes using the existing application note service, which preserves revisions and emits note audit events. Application detail remains the place to review and edit full note history.

Implemented API routes are `GET /api/shortlist?projectId=...`, `GET /api/applications/:applicationId/shortlist`, `PUT /api/applications/:applicationId/shortlist`, and `DELETE /api/applications/:applicationId/shortlist`. Reads require project `view`; add/remove and notes require project `manage`; state-changing API requests retain same-origin protection. No AI or evaluation worker has a shortlist mutation path.

## Phase 7 interview management (implemented locally)

Interviews are explicit manager-created records attached to one tenant, recruitment project, and application. `server/services/interviews.ts` requires project `view` for reads and `manage` for writes. Scheduling locks the application and verifies active shortlist membership in the same tenant/project transaction. A project may have multiple interview records per application. Scheduled interviews can be edited, completed, or cancelled; only scheduled records transition, and repeating a transition is idempotent. Date/time is timezone-aware. Video links must use HTTP(S); a venue or meeting link is required. Interviewer details and optional instructions are manager-provided data.

Completed interviews accept structured manager feedback with 1-5 job-related criterion ratings and notes. Prohibited protected traits and obvious proxies are rejected as criterion names. Each save creates an append-only `interview_feedback_revisions` version, with audit metadata recording revision identity/version but not feedback content. Database triggers reject feedback revision updates/deletes; interview audit resource references are checked against the same tenant's interview row. Feedback is separate from AI evaluation, does not alter evaluation runs, and never changes application status or hiring decisions. The `/interviews` page filters by authorized project and interview status; application details display their interview records. There are no interview stages/kits, external communications, calendar integrations, or AI interviewer in this phase.

## Phase 8 manager-controlled communications (implemented locally)

The Eve registry Gmail entry is a Chat SDK channel for labelled inbox threads; it is not a transactional manager-approved email provider. No suitable installed Gmail sending integration or OAuth configuration is present. `EmailDeliveryProvider` in `server/communications/delivery-provider.ts` is the outbound boundary. Local development uses `LocalTestEmailDeliveryProvider`, which returns a `simulated` result and never sends; `UnavailableEmailDeliveryProvider` explicitly errors. There is no real Gmail adapter yet, so manual Gmail setup is not required or possible in this phase.

`communications` records are scoped by tenant, project, and application. `CommunicationService` requires project `view` for histories and `manage` for drafting, editing, previewing and approving delivery. The saved recipient defaults from the application's candidate profile but is snapshotted on the communication. A preview returns a SHA-256 content hash over the current recipient, subject and body. The manager's approval request must explicitly confirm and echo that hash; stale previews cannot be approved. Approval changes the record to `sending` with a unique idempotency key before calling the provider. Repeated requests with that key return the existing state and do not invoke delivery a second time. Failed attempts remain failed; no automatic retry or follow-up occurs. A new draft is required for another contact attempt. If the process stops while delivery is in progress, the record stays `sending` and is not automatically retried; manual reconciliation is required before configuring a real provider.

The application record stores draft author/editor, approval manager, idempotency key, provider, actual sender email/provider message ID/timestamp on real delivery, or a safe error code on failure. The local test result is explicitly `simulated`, without sender, provider message ID or `sent_at`; the UI states that no email was sent. Audit events cover draft creation/edit, approval, sent, simulated and delivery failure. Audit metadata contains application/project identifiers, changed field names or safe provider/error codes; it excludes recipient address and message content. State changes and audit writes are transactional. No Eve tool or agent has access to sending; approval and delivery are backend manager operations.

The Communications page filters by project/status and provides draft editing, exact preview and explicit approval. Application detail shows that application's communication records. No bulk campaigns, calendar integration, autonomous follow-up or AI-controlled call is implemented. To enable actual Gmail delivery later, add and review an OAuth-backed provider adapter, secret/token storage and scope policy, then test provider idempotency and ambiguous delivery recovery. Until then, the interface never claims a send occurred.

## Phase 9 fairness and audit (implemented locally)

`FairnessAuditService` reads project-scoped evaluation batches/runs and returns evaluation activity, evidence-reference coverage, missing findings, profile/resume presence, rubric criteria, advisory review flags, and consistency comparisons by rubric version. Comparisons use the newest immutable run per application/rubric, include application/run/evidence references, and describe score/status variation without treating it as evidence of discrimination. Missing findings remain unscored. Criteria flags are advisory; criteria are never rewritten and no evaluation state changes.

`GET /api/projects/:projectId/fairness`, `GET /api/projects/:projectId/audit`, and `GET /api/projects/:projectId/audit/export` all require project `view` access and derive tenant scope from the verified session. Audit scoping is performed in PostgreSQL by matching the resource type and ID against the project’s persisted resource tables or validated project/application metadata. Event type, actor, dates, free-text, count and pagination filters are applied in the database; only the requested page is returned. CSV export pages through all matching events and neutralizes spreadsheet formula-leading cells. Project records in other tenants or projects are not included.

## Phase 10 final hardening (implemented locally)

Public submission repeats its idempotency check inside the locked transaction after serializing by project/email, so a retry that races past the initial check returns the original confirmation. If the race required pre-storing a second PDF, the unused object is deleted. Private import upload retries require the same filename and SHA-256 bytes for a reused upload key; changed bytes return a conflict. Regression tests cover both paths. The Fairness audit endpoint applies scoped filters, count, order, limit and offset in PostgreSQL rather than loading the full audit trail into memory before slicing. The database integration test creates multiple pages of audit events and checks accurate counts, export completeness, project authorization and unchanged immutable evaluation output.

Authentication remains local-development-only; no production identity provider is implemented. The installed local email provider only simulates delivery; Gmail OAuth/sending is not verified. OCR requires optional local Tesseract installation. Groq extraction and evaluation were smoke-tested live through Eve 1.10 using a synthetic prompt-injection resume; this does not verify Gateway credentials or production throughput. The production release gate remains separate and requires provider setup, security review, backup/restore, retention, and operational recovery decisions.
## Logical data model

```mermaid
erDiagram
  ORGANIZATION ||--o{ ORGANIZATION_MEMBERSHIP : has
  USER ||--o{ ORGANIZATION_MEMBERSHIP : joins
  ORGANIZATION_MEMBERSHIP ||--o{ AUTH_SESSION : authenticates
  USER ||--o{ AUTH_SESSION : owns
  ORGANIZATION o|--o{ AUDIT_EVENT : scopes
  USER o|--o{ AUDIT_EVENT : acts
  ORGANIZATION ||--o{ RECRUITMENT_PROJECT : owns
  ORGANIZATION_MEMBERSHIP ||--o{ RECRUITMENT_PROJECT : creates
  RECRUITMENT_PROJECT ||--o{ PROJECT_MEMBERSHIP : grants_access
  ORGANIZATION_MEMBERSHIP ||--o{ PROJECT_MEMBERSHIP : is_member
  ORGANIZATION_MEMBERSHIP ||--o{ PROJECT_MEMBERSHIP : assigns_role
  RECRUITMENT_PROJECT ||--o{ PROJECT_CONFIGURATION_VERSION : versions
  ORGANIZATION_MEMBERSHIP ||--o{ PROJECT_CONFIGURATION_VERSION : authors
  ORGANIZATION ||--o{ CANDIDATE : identifies
  CANDIDATE ||--o{ APPLICATION : has_applications
  RECRUITMENT_PROJECT ||--o{ APPLICATION : receives
  PROJECT_CONFIGURATION_VERSION o|--o{ APPLICATION : captured_by
  RECRUITMENT_PROJECT ||--o{ APPLICATION_QUESTION : configures
  APPLICATION ||--o{ APPLICATION_DOCUMENT : owns_documents
  APPLICATION ||--o{ APPLICATION_ANSWER : owns_answers
  APPLICATION_QUESTION ||--o{ APPLICATION_ANSWER : answered_as
  APPLICATION ||--o{ APPLICATION_PROFILE_SNAPSHOT : versions_profile
  APPLICATION ||--o{ DOCUMENT_PROCESSING_JOB : queues_document_work
  APPLICATION_DOCUMENT ||--o{ DOCUMENT_PROCESSING_JOB : processes
  DOCUMENT_PROCESSING_JOB ||--o{ DOCUMENT_PROCESSING_PAGE : records_each_attempt_page
  DOCUMENT_PROCESSING_JOB ||--o| APPLICATION_PROFILE_SNAPSHOT : creates_at_most_one_snapshot
  APPLICATION ||--o{ DOCUMENT_PROCESSING_PAGE : scopes_page_text
  APPLICATION_DOCUMENT ||--o{ DOCUMENT_PROCESSING_PAGE : provides_page_source
  APPLICATION_PROFILE_SNAPSHOT ||--o{ PROFILE_SNAPSHOT_DOCUMENT : cites
  APPLICATION_DOCUMENT ||--o{ PROFILE_SNAPSHOT_DOCUMENT : referenced_by
  RECRUITMENT_PROJECT ||--o{ APPLICATION_IMPORT_SESSION : stages
  APPLICATION_IMPORT_SESSION ||--o{ APPLICATION_IMPORT_RECORD : contains
  APPLICATION_IMPORT_RECORD o|--o| APPLICATION : confirmed_as
  APPLICATION ||--o{ APPLICATION_STATUS_HISTORY : records
  APPLICATION ||--o{ APPLICATION_NOTE : contains_notes
  APPLICATION_NOTE ||--o{ APPLICATION_NOTE_REVISION : preserves_edits
  APPLICATION ||--o| APPLICATION_SHORTLIST : manager_membership
  RECRUITMENT_PROJECT ||--o{ INTERVIEW : schedules
  APPLICATION ||--o{ INTERVIEW : has_interviews
  ORGANIZATION_MEMBERSHIP ||--o{ INTERVIEW : creates_or_transitions
  INTERVIEW ||--o{ INTERVIEW_FEEDBACK_REVISION : preserves_feedback
  ORGANIZATION_MEMBERSHIP ||--o{ INTERVIEW_FEEDBACK_REVISION : authors
  APPLICATION ||--o{ CANDIDATE_DUPLICATE_SUGGESTION : suggests
  CANDIDATE ||--o{ CANDIDATE_DUPLICATE_SUGGESTION : current_identity
  CANDIDATE ||--o{ CANDIDATE_DUPLICATE_SUGGESTION : possible_identity
  RECRUITMENT_PROJECT ||--o{ EVALUATION_RUBRIC_VERSION : versions_rubric
  EVALUATION_RUBRIC_VERSION ||--o{ EVALUATION_BATCH : snapshots_rubric
  PROJECT_CONFIGURATION_VERSION ||--o{ EVALUATION_BATCH : snapshots_job
  EVALUATION_BATCH ||--o{ EVALUATION_BATCH_ITEM : selects_applications
  APPLICATION ||--o{ EVALUATION_BATCH_ITEM : selected_in_batch
  APPLICATION_PROFILE_SNAPSHOT ||--o{ EVALUATION_BATCH_ITEM : pins_profile_version
  EVALUATION_BATCH_ITEM ||--o| EVALUATION_RUN : produces
  EVALUATION_RUN o|--o{ EVALUATION_RUN : predecessor
  APPLICATION ||--o{ COMMUNICATION : has_communications
  ORGANIZATION_MEMBERSHIP ||--o{ COMMUNICATION : authors_approves_sends
```

The 31 tables currently implemented in `server/db/schema/` include identity/session/audit data, projects and memberships, tenant-scoped candidates, applications and their source records, profile snapshots, imports, application history, duplicate suggestions, evaluation rubric versions, batches, selected batch items, immutable evaluation runs, application-scoped shortlist membership, interviews, immutable interview feedback revisions, and manager-controlled communications. One candidate may have multiple applications. Every run references one application and the exact profile snapshot/version evaluated. Rubric, job configuration, model/prompt/scoring versions, result evidence, and prior-run links are preserved. Shortlist state is separate from application status; shortlist transitions, interview lifecycle changes, feedback revisions, communication actions and deletion events remain attributable in append-only audit history. Projects and applications use `deleted_at` soft-delete timestamps; linked application/evaluation/interview/communication data is never physically removed by manager deletion.

A public project has an opaque UUID public identifier separate from its internal project ID. Current configuration is a structured JSONB value; every saved configuration/question change appends an immutable `project_configuration_versions` snapshot containing the relevant question text/type/options. Each application records the configuration version presented when it was submitted/imported. The current question rows can be edited or archived without changing answer snapshots. Idempotency key/checksum fields are scoped to tenant and project.

Candidate email and phone are normalized inside the tenant for conservative exact-match suggestions. Duplicate suggestions store the two identities, application/project, match signal, review status, and reviewer. Confirming a suggestion reassigns only that application's candidate reference; it never deletes/merges candidate rows or moves application-owned data. A candidate cannot have two applications for the same project. Duplicate detection never rejects or prevents a new cross-project application.

Organizations have unique lowercase URL slugs and explicit active/suspended/closed status. User email is globally unique and stored in lowercase; users are separate from organization membership so one user may join multiple organizations. Organization roles (`owner`, `admin`, `manager`) live on memberships. A project creator must be an organization member. The database allows the creator's initial project-manager membership only during project creation; a trigger rejects self-grants and self-promotion after that point. Other project role assignments require owner/admin authorization and an active target organization membership. Organization membership does not automatically grant access to every project.

All foreign keys use `ON DELETE RESTRICT` and `ON UPDATE RESTRICT`; physical deletion cannot cascade away application history. Project archive/close, project/application soft deletion, membership removal, question archive, and import cancellation are lifecycle operations. Deleting a project soft-deletes each active application, disables public intake, cancels queued/processing document jobs and pending evaluation items, and records an application deletion event for each affected application plus a project deletion event in the same database transaction. Deleting an application performs the same application-scoped cancellation. Evaluation batch/item cancellation is tracked separately; existing evaluation runs, resumes, answers, notes, interviews, communications and audit events remain unchanged. Reads and actions in active recruitment workflows exclude deleted records. An in-flight approved communication causes deletion to return a conflict until that provider attempt is reconciled. Local files remain in storage for historical retention; deletion does not purge bytes. Document, answer, profile snapshot, snapshot-document, configuration-version, status-history, note-revision, and audit updates/deletes are rejected by database triggers. Current manager notes remain editable but every edit stores the prior body in an immutable revision row. `created_at`/`updated_at` are timezone-aware. Define approved retention, deletion, legal-hold, and production recovery policies before production.
### Phase 2C application records and storage

`application_documents` stores metadata only: tenant/application, document type, display filename, opaque storage key, PDF MIME type, byte count, lowercase SHA-256, optional uploading organization member, and creation time. Each new submission receives a new document record and storage key; bytes never enter PostgreSQL. `application_questions` belongs to one tenant/project with unique display order and type-specific options; Zod 4 validates the question contract. `application_answers` carries redundant organization/project keys so composite FKs ensure its application and question share both scopes. It records the exact question wording/type and JSONB answer value; absence is represented by no answer row; required public question answers reject empty strings and empty choice selections at the API boundary. The current schema allows one immutable current answer per application/question; revisions are intentionally deferred until an append-only answer-revision contract is designed.

`application_profile_snapshots` is immutable and versioned per application. Its Zod 4 `profileData` contract separates `extractedClaims`, `verifiedFacts`, `inferences`, `missingEvidence`, and `uncertainty`. Claims/facts/inferences require evidence references (document or answer, with optional page, section, and text span). `application_profile_snapshot_documents` normalizes source-document IDs and uses composite FKs to prevent cross-application references. This phase defines validation and persistence only; it does not extract or generate profile data.

`FileStorageProvider` in `server/storage/types.ts` defines `put`, `get`, `delete`, `exists`, and `getMetadata`; `LocalFileStorage` is the Windows development adapter. The default root is `%LOCALAPPDATA%\ResumeMountain\files`, outside the repository and public frontend. `LOCAL_STORAGE_ROOT` can override it only with an absolute path outside the repository. Uploads accept PDF extension, optional claimed MIME `application/pdf`, and a `%PDF-` content signature; the browser MIME is never sufficient. Empty files, mismatches, invalid names and sizes above `MAX_DOCUMENT_SIZE_BYTES` are rejected. Names are sanitized display metadata only. Opaque UUID keys, path containment checks, private directory/file modes, exclusive staging, SHA-256 calculation, and same-volume atomic hard-link publication protect against path traversal and overwrites. Failed writes remove staging/partial objects. Reads verify the stored checksum before returning a stream; internal paths and OS errors are not exposed. Phase 3 adds authorized upload/download and persists each object key/checksum with its application document metadata.

The local adapter is a single-machine development store, not backup or durable production object storage. Restrict filesystem access to the application account, back up separately, and establish malware scanning, retention/deletion, legal hold, encryption-at-rest and operational recovery before production. Uploaded bytes remain untrusted and are never executed, parsed, OCRed, or passed to Eve in Phase 2C. `delete` is an infrastructure primitive for controlled retention/orphan cleanup; it is not exposed as a manager or browser operation.

Eve’s workflow world stores execution state separately from product data. Locally, use Eve’s documented local world for durable `eve start` verification, or the Postgres world against local PostgreSQL when configured. Keep workflow tables, credentials, pool sizing, backups and retention separate from product tables even if they share one local server. Production workflow world and hosting are deferred to final release.

## Database and background processing

Phase 2A adds `server/db/config.ts`, `client.ts`, `health-check.ts`, and `runtime.ts`. Later phases add identity/recruitment tables, application documents/questions/answers/profile snapshots, persistent sessions and immutable audit events, versioned project configuration, imports/notes/status history/duplicate suggestions, resume processing, evaluations, shortlists, interviews, communications, and soft deletion. Migrations `0000_powerful_james_howlett.sql` through `0017_solid_micromacro.sql` establish the schema and PostgreSQL guards, including immutable application profiles and evaluation runs, append-only audit resources, application-scoped workflow records, lease/retry fields and deletion/cancellation state. `drizzle.config.ts` uses server-only `DATABASE_URL`; migrations are generated, reviewed, checked, and applied explicitly. PostgreSQL runs in local Docker Compose with a persistent named volume bound to loopback. Never migrate automatically on API startup or use `drizzle-kit push`.

The runtime lazily initializes one bounded `pg` pool and one typed Drizzle client on API startup. Pool maximum and idle, connect, query and statement timeouts are environment-configurable and validated. On SIGINT/SIGTERM, the HTTP server closes before the pool is drained. Configuration failures are logged using variable names only; connectivity and pool logs omit connection strings, SQL and passwords. Route/database calls should use the shared Drizzle client. Future domain services must wrap related writes and audit records in `db.transaction(async tx => ...)`; propagate failures so the transaction rolls back. Keep external side effects outside open DB transactions and use explicit idempotency/outbox patterns when added.


`npm run db:seed:local` is the explicit development-only identity bootstrap.
`npm run db:sessions:cleanup` manually removes expired session rows; there is no cleanup worker.
`npm run test:api` uses Node built-in tests for API/auth, storage, rate-limit, processing, evaluation, fairness, and Zod contract behavior.
`npm run test:db` runs PostgreSQL schema, authorization, persistence, public/private intake, evaluation, fairness/audit, shortlist, interview, and communication integration tests when `DATABASE_URL` is set. Fixtures use unique IDs or a rolled-back transaction; they never truncate shared tables or remove the Docker volume. Before release, apply migrations and run `db:check`/`test:db` against both the existing development DB and an isolated, disposable PostgreSQL 17 container with no mounted volume. PostgreSQL is product source of truth; processing/evaluation workers use PostgreSQL leases and retry state; no Redis/BullMQ queue is used. Eve workflow state remains separate from product data.

## Inspected compatibility baseline

- Installed/locked Eve: 1.10.0; Eve package Node requirement `>=24`; project declares Node `26.x`.
- Eve 1.10 includes `eve/vite`, `eve/react`, and the documented typed tools, approvals, connections, hooks, subagents, evals, and workflow APIs. Its Vite guide requires Vite 8.3 or later; React 19 is an optional peer. [Eve Vite guide](https://eve.dev/docs/guides/frontend/vite)
- Installed: Drizzle ORM `0.45.4`, Drizzle Kit `0.31.11`, `pg` `8.23.1`, `@types/pg` `8.23.1`, AI SDK `^7.0.172`, Zod `4.6.7`, `@vercel/connect` 2.9.2, TypeScript 7.0.2. Storage SDK, Redis/BullMQ and Google API packages remain absent.
- Drizzle supports PostgreSQL through `node-postgres` and `postgres.js`. [Drizzle PostgreSQL guide](https://orm.drizzle.team/docs/get-started-postgresql)
- Current BullMQ docs describe Redis 6.2+ for its documented setup. [BullMQ introduction](https://docs.bullmq.io/guide/introduction)
- Verify local compatibility against Windows, Node.js 26 and npm during implementation. No production host is required to build or verify locally; check host-specific compatibility only after selecting production hosting in the final release phase.

## Unresolved decisions

1. Production authentication provider, external identity mapping and organization selection. Local persisted sessions and project authorization are implemented in Phase 2D but are not production authentication.
2. Workflow-world schema/retention boundaries and whether to use the separate local PostgreSQL workflow world for durable verification. Product tables are separate from Eve's workflow state.
3. Malware scanning, retention/deletion policy, and the source-document correction UX. Phase 4 currently accepts PDF only and uses local Tesseract optionally.
4. Rubric semantics, weighting, missing-data behavior, reviewer disagreement and fairness-monitoring approach.
5. Duplicate matching thresholds and manager resolution rules.
6. Google OAuth account model/scopes/token storage, invitation templates and failure recovery.
7. `tel:` handoff or phone provider.
8. Data and audit retention/deletion, model data-processing settings, and demographic monitoring policy.
9. Whether OCR/ingestion needs a separate queue in a later scale phase; Phase 4 uses the PostgreSQL job queue and does not add Redis/BullMQ.
10. Production hosting, production infrastructure, and production provider choices; explicitly defer these until final release after local completion and verification.

## Phase 4: resume intelligence pipeline (implemented locally)

Public submission and explicitly confirmed private import now create an application-scoped `document_processing_jobs` row in the same database transaction as the accepted application/document. Unconfirmed private import records do not enqueue work. Both paths then use the same Node worker, PDF extraction, OCR fallback, normalization, Eve schema extraction, provenance validation, and profile snapshot service.

```mermaid
flowchart LR
  Intake[Public accepted submission or confirmed private import] --> Job[(PostgreSQL processing job)]
  Job --> Claim[Lease and attempt claim with SKIP LOCKED]
  Claim --> Storage[Verified local storage read and checksum]
  Storage --> PDF[PDF.js per-page text extraction]
  PDF --> Detect{Page has sufficient text?}
  Detect -->|Yes| Normalize[Normalize while preserving page text]
  Detect -->|No| OCR[Local Tesseract OCR per page]
  OCR --> Normalize
  Normalize --> Pages[(Per-attempt page text and OCR confidence)]
  Pages --> Eve[Server-side Eve Client structured output]
  Eve --> Validate[Zod schema and exact quote validation]
  Validate --> Tx[Application lock and atomic persistence]
  Tx --> Snapshot[(Immutable application profile snapshot)]
  Tx --> Audit[(Tenant-scoped append-only audit)]
  Tx --> UI[Authorized manager profile and evidence view]
```

```mermaid
stateDiagram-v2
  [*] --> queued
  queued --> processing: worker leases row
  processing --> completed: all usable pages and profile persisted
  processing --> partially_completed: OCR/AI/page or evidence gaps
  processing --> queued: transient failure with attempts remaining
  queued --> processing: retry poll or expired lease recovery
  processing --> failed: permanent failure or retry budget exhausted
  failed --> queued: manager retry creates a new job
  completed --> queued: manager reprocess creates a new job
```

`document_processing_jobs` has a tenant/project/application/document composite key, an idempotency key unique within the tenant, a bounded attempt count, retry delay, lease owner/expiry, state/stage, and safe error code/message. The single-process local worker polls this database queue. `FOR UPDATE SKIP LOCKED` avoids duplicate claims across API processes; a ten-minute lease is renewed while processing and expires after a crash so another worker can resume. A new attempt writes new page rows. The processing job commits a single profile snapshot, its document link, its terminal state, and audit events in one transaction while locking the application to serialize per-application profile versions. A unique partial index prevents more than one snapshot per job. Reprocessing/retry creates a new job and never overwrites a prior snapshot. Page rows reject updates; snapshots reject updates and are append-only through application behavior. Physical cleanup remains an administrative retention operation and is not exposed in the UI.

`server/processing/pdf-extractor.ts` uses `pdfjs-dist` 6.5.438 and `@napi-rs/canvas` 0.1.80 (both locally installed). It extracts each page, preserves useful line ordering, handles PDF.js password errors as `encrypted_pdf`, rejects malformed input and more than 100 pages, and caps each rendered page at 18 million pixels. The existing upload limit defaults to 20 MiB; the worker also rejects any read above 25 MiB. Scanned-page detection is per page (fewer than 24 text characters triggers OCR). OCR runs only against those pages. Original text and normalized text remain separately stored on per-attempt page records. Normalization uses NFKC and whitespace cleanup, and only removes repeated lines matching conservative page-number/resume/confidential boilerplate patterns; it does not remove email or URL lines.

The local `TesseractOcrProvider` invokes `tesseract.exe` using `spawn` with `shell: false`, isolated temporary PNGs, bounded output, a timeout, and cleanup in `finally`. Missing Tesseract does not stop API startup or fail digital-only PDFs: affected scanned pages become failed and the job/profile is explicitly marked partial. No OCR success is claimed without returned text. See [local Windows OCR setup](docs/LOCAL_RESUME_PROCESSING.md). OCR confidence is retained when Tesseract returns word confidence.

The backend imports Eve 1.10's documented `Client` from `eve/client`, creates sessions with shared Zod 4 output schemas, and reads `delivery.result().data`. Resume extraction and evaluation both run through the Eve root agent; the application does not make standalone model-provider calls. The root agent uses Eve's documented dynamic model selection. `AI_PROVIDER=groq`, `AI_MODEL=openai/gpt-oss-120b`, and server-only `GROQ_API_KEY` select direct Groq for local development. `AI_PROVIDER=gateway` with `AI_MODEL=openai/gpt-6-luna-fast` retains the previous Gateway route. The `@ai-sdk/groq` model is compatible with the installed AI SDK; the direct model's 131,072-token context window is declared in the dynamic selection. The API requires the key in Groq mode but does not return it from environment parsing or send it to React. Eve's local development auth permits the server-to-server client call; production Eve service authentication remains a release prerequisite. The Groq transport serializes requests and spaces starts by 2.5 seconds. The installed AI SDK's bounded default retry policy handles retryable 429 errors; resume processing has bounded exponential worker retry, while evaluation retries require a manager action. Provider/model identifiers are recorded in each evaluation batch/run and profile snapshot. The built-in self-delegation tool remains disabled (`tool: false`); no candidate-data tools are authored. The server passes only normalized page text/evidence, never storage paths or database access, and refuses to invent output when Eve fails.

The extraction schema asks for exact source quotes and page numbers for each field/item. The backend accepts only quotes found verbatim in normalized page text and calculates page-local character offsets. Unmatched claims are omitted and recorded as missing information. Every accepted document reference includes the immutable document row ID/version, page, extraction method, exact quote and span, plus OCR confidence when available. Explicit application answer provenance is supported by the shared evidence schema, but Phase 4 does not feed questionnaire answers into resume extraction. Deterministic email/phone recognition is kept minimal, requires a matching source substring, and is labeled `deterministic_fact`; the AI profile itself is informational and never a suitability decision. No protected-trait, personality, intelligence, proficiency, career-gap, scoring, ranking, shortlist, contact, or hiring inference is produced.

New local APIs (all require the existing manager session, tenant context, and project authorization; state-changing calls additionally require same-origin validation):

| Route | Behavior |
|---|---|
| `GET /api/applications/:applicationId/processing` | Returns that application?s processing jobs, per-page status/confidence, and linked historical profile snapshots. |
| `POST /api/applications/:applicationId/documents/:documentId/process` | Explicitly starts a new profile-processing run for an application document. |
| `POST /api/applications/:applicationId/processing/:jobId` | Manager retry for a retryable failed job; creates a new job and preserves the failed one. |

The application detail page polls while a job is queued/processing, shows partial/failed states and actionable safe messages, renders extracted sections with evidence quotes and page numbers, and lists immutable profile versions. Retry/reprocess are manager actions; authorization is checked by the API service even if a client forges a request. Candidate decisions remain outside this phase.

Phase 4 migrations `0006_peaceful_bloodstorm.sql` through `0009_broad_mimic.sql` add page processing and profile provenance. Phase 5 migrations `0010_slim_zombie.sql` and `0011_spotty_firelord.sql` add tenant/project-scoped rubric versions, explicit evaluation batches, pinned batch items, immutable runs, audit event types, and database triggers protecting snapshot/result history. The local database was upgraded in place; existing data and Docker volume were retained.
