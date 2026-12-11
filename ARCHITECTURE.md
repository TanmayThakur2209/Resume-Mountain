# Resume Mountain Architecture

**Status:** Phases 1Aâ€“1D, 2Aâ€“2D, and Phase 3 are implemented locally. Phase 3 adds PostgreSQL-backed recruitment projects, public applications, staged private resume intake, application management, authorization, and domain audit records. Development and verification use Windows, Node.js 26, and npm. Production deployment, production infrastructure, and hosting selection remain deferred until the final release phase. Production authentication, OAuth ownership, parser/scanner providers, and production storage remain later decisions.

## Goals and invariants

- Public recruitment (posting, criteria, configurable application form) and private recruitment (evaluation brief and bulk upload) converge on one normalization, validation, duplicate-detection, and evaluation pipeline.
- A manager explicitly starts each evaluation batch. Intake never initiates evaluation or changes a hiring status.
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
  UI <-->|Session stream and approvals| EveHTTP[Eve HTTP routes]
  API --> Domain[Domain services and authorization]
  API --> EveHTTP
  EveHTTP --> Root[Root recruitment agent]
  Root --> Tools[Typed Eve tools]
  Root --> Reviewers[Reviewer subagents]
  Tools --> Domain
  Root --> WF[Eve durable workflow]
  WF --> Domain
  Domain --> PG[(PostgreSQL product data)]
  Domain --> Storage[File storage abstraction]
  Storage --> LocalFiles[(Local Windows file storage)]
  Storage -. future adapter .-> S3[(S3-compatible storage)]
  WF --> World[(Local Eve Workflow world)]
  Domain --> Google[Google OAuth and Gmail API]
  Domain --> Parser[Parser and OCR provider]
  Domain -. optional, separate workload .-> Queue[Redis and BullMQ]
  Queue --> Parser
  Root --> Hooks[Hooks: event mirror and telemetry]
  Hooks --> Audit[(Append-only domain audit events)]
```

The application API/domain services own authentication, authorization, transactions, candidate/project state, deterministic scoring, external effects, and the source of truth. Eve coordinates model work, approvals, and resumable agent activity. Eve session history is not the hiring-domain audit log. The implemented local API runs as a separate Node HTTP service; Vite proxies `/api/*` to it and Eve's installed `eveVite()` plugin proxies `/eve/v1/*` through the same browser origin. Authentication, database access, file storage, and integrations remain modular so production providers can be introduced later without changing product workflows.

## Windows-first local development

The primary development environment is Windows with PowerShell, Node.js 26, npm, local PostgreSQL, and local filesystem storage. Do not select or configure a production host in Phase 0. Complete the product and verify it locally before considering production infrastructure in the final release phase.

### Local services and provider abstractions

- **Frontend:** React 19 + TypeScript + Vite 8.4 on `127.0.0.1:5173`. `vite.config.ts` keeps the existing `eveVite()` integration and proxies `/api` to `127.0.0.1:3001`.
- **Backend:** Node.js 26 native HTTP server with TypeScript type stripping; no additional HTTP framework. `server/index.ts` starts the API on loopback, `server/app.ts` routes requests, and middleware provides consistent errors and low-PII request logging. Start it beside Vite/Eve.
- **Database (Phases 2Aâ€“2D implemented):** PostgreSQL 17 in local Docker Compose, bound only to `127.0.0.1`, with a named persistent volume and health check. `server/db/` owns validated server-only configuration, one lazy `pg` pool, the typed Drizzle client, 14 identity/recruitment/application/session/audit tables, readiness checks, and shutdown. Drizzle migrations are version-controlled and explicitly applied. Eve durable workflow storage remains distinct and uses its documented local workflow world by default.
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
| `DATABASE_POOL_MAX` | Optional runtime pool size; defaults to `5`, valid range `1â€“20`. |
| `DATABASE_IDLE_TIMEOUT_MS` | Optional idle pool connection timeout; defaults to `30000`. |
| `DATABASE_CONNECTION_TIMEOUT_MS` | Optional pool connection timeout; defaults to `5000`. |
| `DATABASE_QUERY_TIMEOUT_MS` | Optional query timeout; defaults to `10000`. |
| `DATABASE_STATEMENT_TIMEOUT_MS` | Optional PostgreSQL statement timeout; defaults to `10000`. |
| `WORKFLOW_POSTGRES_URL` | Optional local PostgreSQL URL if Eve is configured with the Postgres workflow world; otherwise leave unset and use the documented local world. |
| `STORAGE_PROVIDER` | `local` for Windows development; future adapter selection is configuration-driven. |
| `LOCAL_STORAGE_ROOT` | Optional absolute local resume/object directory, outside the repository. Defaults to `%LOCALAPPDATA%\ResumeMountain\files`. |
| `MAX_DOCUMENT_SIZE_BYTES` | Optional maximum document size; defaults to 20 MiB and is bounded to 100 MiB. |
| `AUTH_PROVIDER` | Required explicit value `local-development`; startup rejects missing/unsupported providers and refuses production mode. |
| `LOCAL_AUTH_EMAIL`, `LOCAL_AUTH_PASSWORD` | Required local sign-in credentials; password must be at least 12 characters. Keep only in ignored `.env.local`. |
| `LOCAL_AUTH_USER_ID`, `LOCAL_AUTH_TENANT_ID`, `LOCAL_AUTH_DISPLAY_NAME`, `LOCAL_AUTH_ROLE` | Required server-side local manager identity selector; the user, organization, active membership and role must already exist in PostgreSQL. The browser cannot choose these values. |
| `LOCAL_AUTH_ORGANIZATION_NAME`, `LOCAL_AUTH_ORGANIZATION_SLUG` | Required only for `npm run db:seed:local`; configure the initial organization for explicit local bootstrap. The command refuses production and never upgrades existing memberships. |
| `SESSION_TTL_SECONDS` | Optional session lifetime from 300 to 604800 seconds; defaults to 28800 seconds. |
| `AI_GATEWAY_API_KEY` / `OPENAI_API_KEY` | Optional local model credentials, depending on the selected Eve model route. |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI` | Optional Gmail OAuth configuration; omit when using a fixture adapter. |
| `RESUME_PARSER_PROVIDER`, `RESUME_PARSER_API_KEY` | Optional parser/OCR adapter and credential. |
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
npm run test:db # optional integration check; requires DATABASE_URL and running PostgreSQL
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

### React client

`src/lib/api/client.ts` provides the typed same-origin JSON client, credentials-included cookie requests, consistent `ApiClientError`, and abort/timeout handling; `src/lib/api/auth.ts` and `src/lib/api/health.ts` expose authentication and health calls. `src/app/auth/AuthProvider.tsx` loads identity from `/api/auth/me`, tracks loading/authenticated/unauthenticated/error states, and submits login/logout actions. `RequireAuth` protects the application shell and keeps an internal return destination; `/login` is outside the protected shell. The UI uses role and tenant values only as identity display data, never as its authorization decision. The Topbar displays the authenticated manager identity and a sign-out action. `src/features/evaluations/components/EveAgentPanel.tsx` remains a clearly labeled local development Eve chat, not a recruitment evaluation engine; it must not receive candidate information.

React owns the public job/application pages and manager project/application screens. The dashboard, project list/configuration, application list/detail, question form preview, private import review, and public application form use typed APIs. Later shortlist, interviews, communications, and fairness workflows remain separate feature areas. The Eve development chat remains separate; no recruitment candidate data is sent to it.

Visual direction: warm off-white surfaces, muted sage and beige, rounded cards, narrow dotted sidebar, clean typography, monospaced microcopy, restrained animation, spacious premium SaaS dashboard, and original Resume Mountain branding/illustrations. Do not copy WeekSync branding or assets. The linked page was unavailable for direct inspection during the earlier inspection; this description is the available reference.

### Backend and Eve boundaries

Implemented API structure: `server/index.ts` validates configuration and starts the native Node HTTP service; `server/app.ts` dispatches health, auth, and recruitment routes; `server/routes/recruitment.ts` provides the project/application/public intake API; `server/services/projects.ts` and `applications.ts` own tenant-scoped domain transactions and authorization; `server/middleware/` handles errors, request logging, public intake rate limits, and same-origin protections; `server/auth/` provides provider/session interfaces and local-only auth; `server/db/` owns PostgreSQL, Drizzle schemas, repositories, migrations, and persistence tests; `server/storage/` defines the local `FileStorageProvider`; `shared/schemas/` defines strict Zod 4 contracts. API responses use `{ ok: true, data }` or `{ ok: false, error: { code, message } }`. `GET /api/health` is liveness; `GET /api/ready` checks PostgreSQL and returns 503 without exposing connection details when unavailable. Recruitment responses are tenant/project authorized except explicitly public job reads/submissions. Unknown paths use the common error envelope. No production auth provider is implemented.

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

#### Future Eve identity boundary

The Eve browser channel currently uses Eve's local-development auth path independently of the application session. No application user or candidate data is sent to Eve. For future evaluation, the browser must ask the application API to start work; the API validates the HTTP-only session, maps the verified identity to a persisted user and active organization membership, derives tenant/user/role from that membership, authorizes project membership, and records the manager action. Only then may a server-side workflow/tool receive the scoped project/application IDs and minimum required, versioned profile/evidence snapshot. Eve tools must call application services that repeat tenant/project authorization and state checks. Never accept browser-supplied role, tenant, manager identity, or raw unrestricted database access as authorization. Phase 2D connects application authentication to persisted users and memberships and stores sessions in PostgreSQL. Eve itself still uses its own local-development channel auth and receives no application identity or candidate data.

#### Implemented API responses

```json
{"ok":true,"data":{"status":"ok","application":"Resume Mountain","environment":"development","timestamp":"2026-12-11T00:00:00.000Z"}}
{"ok":true,"data":{"status":"ready","dependencies":{"database":"available"}}}
{"ok":false,"error":{"code":"not_ready","message":"A required service dependency is unavailable.","details":{"dependencies":{"database":"unavailable"}}}}
{"ok":false,"error":{"code":"not_found","message":"The requested API route was not found."}}
```

The timestamp is generated at request time. Readiness checks PostgreSQL; liveness remains process-only and succeeds when PostgreSQL is unavailable.

### Eve frontend integration (installed Eve 1.10.0)

The installed `node_modules/eve/docs/guides/frontend/vite.mdx`, `guides/frontend/index.mdx`, `guides/frontend/use-eve-agent/index.mdx`, and `API-INDEX.md` were checked before implementation. The existing `eveVite()` plugin remains configured and handles `/eve/v1/*` through Vite's development/preview origin; do not add an independent Eve proxy, guess SDK endpoints, or expose model credentials. The React integration uses documented `useEveAgent` (`send`, `respond`, `newSession`, session callbacks, messages/status/error) and `openInteractions(view)` APIs. It excludes sign-in prompts from ordinary approval/question responses, renders supported prompts, and answers only after a deliberate human click/submission. On session changes, it stores only the opaque Eve session ID in `sessionStorage`; resume uses the documented `initialSession: { sessionId, streamIndex: 0 }` and `resume: true` options, so the Eve service replays its session history. Reset clears the cursor. The session cursor is a convenience, not product audit history.

Eve's generated `agent/channels/eve.ts` remains untouched. Local interaction uses its configured `localDev()` auth behavior through Eve's local development proxy; this is distinct from the newly implemented application cookie session. The generated `placeholderAuth()` remains unsuitable for production. The app authentication foundation does not authenticate the Eve channel, pass manager context to Eve, or connect it to evaluation. Do not treat the app cookie as Eve authorization unless a documented Eve auth integration is implemented and verified. Current Vite service ports are frontend `5173` (default, unless occupied), API `3001`, and Eve's internal development port managed by the installed Eve Vite plugin. The browser only addresses `/api` and `/eve/v1` on the Vite origin; no CORS setup is needed.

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
| `POST /api/projects/:projectId/status` | Validated publish, activate, hold, close, archive, or restore transition. |
| `/api/projects/:projectId/questions` | List/create/update/archive questions; `POST .../reorder` changes order. Archived questions remain in historical answers. |
| `/api/projects/:projectId/members` | Owner/admin add, update, or remove project memberships. |
| `/api/projects/:projectId/import-sessions` | Start, inspect, cancel, upload files, edit staged candidate fields, discard files, and explicitly confirm an import. |
| `GET /api/applications?projectId=...` | Project-scoped search, status/source filters, allowlisted sorting, and pagination. Project is required. |
| `GET /api/applications/:applicationId` | Candidate/application detail, resumes, answer snapshots, manager notes, status history, profile-snapshot history, and possible identity matches. |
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

Resume extraction/OCR, profile extraction, evaluation runs, Eve candidate tools, manager shortlist workflow, interviews, Gmail, call initiation, production OAuth, and deployment remain out of scope. These manager intake routes send no candidate data to Eve.

## Shared intake and normalization (planned after Phase 3)

The diagram below describes the intended downstream resume normalization/evaluation flow for later phases. Phase 3 currently stores submitted files and answers only; it does not run parsing, normalization, or evaluation.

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

## Evaluation and manager-controlled workflow

```mermaid
sequenceDiagram
  actor M as Manager
  participant UI as React UI
  participant API as Application API
  participant DB as PostgreSQL
  participant WF as Eve durable workflow
  participant Score as Deterministic scorer
  participant Rev as Reviewer subagents
  M->>UI: Explicitly start project evaluation
  UI->>API: Start batch with criteria version
  API->>API: Authenticate, authorize, validate state
  API->>DB: Append immutable run snapshot and audit event
  API->>WF: Start workflow with run ID
  WF->>DB: Read snapshot and profile versions
  WF->>Score: Calculate experience and weighted scores
  WF->>Rev: Request bounded evidence-based review
  Rev-->>WF: Findings, evidence IDs, uncertainty, flags
  WF->>DB: Append results and run status
  UI->>API: Request recommendation and evidence
  API-->>UI: Review material; candidate status unchanged
  M->>UI: Explicit shortlist action
  UI->>API: Submit authorized manager decision
  API->>DB: Append decision and audit event
```

```mermaid
flowchart LR
  Snap[Immutable run inputs and rubric] --> Det[Deterministic calculations]
  Snap --> Skills[Skills and experience reviewer]
  Snap --> Evidence[Evidence and integrity reviewer]
  Snap --> Fair[Fairness and quality auditor]
  Det --> Combine[Validated result]
  Skills --> Combine
  Evidence --> Combine
  Fair --> Combine
  Combine --> Explain[Evidence-linked explanation, uncertainty, flags]
  Explain --> Manager[Manager review]
  Manager -->|Explicit action| Shortlist[Shortlist, stage, or final decision]
  Combine -. never .-> Reject[Automatic rejection]
  Combine -. never .-> Contact[Automatic communication]
```

Every run snapshots candidate/profile versions, job/criteria/rubric/weights, normalizer and parser versions, model/prompt/reviewer versions, deterministic scoring version, evidence references, and timestamps. Run inputs/results are append-only through normal application APIs. A corrected profile or changed criteria produces a new linked run; it does not rewrite prior results. Results include score breakdown, cited evidence, missing data, uncertainty, reviewer disagreement, and fairness/quality flags.

## Fairness and evidence controls

- Use explicit, job-related, versioned criteria consistently for candidates included in the same run.
- Exclude protected attributes from scoring inputs and review obvious proxies before adding features. Any separately governed demographic data for monitoring must be isolated from scoring and reviewer input.
- Surface missing or uncertain information instead of silently treating absence as proof of no skill; expose when a score is incomplete and why.
- Audit evidence coverage, reviewer agreement, score consistency and outcome patterns. Fairness evaluations are quality controls, not proof of legal compliance or grounds for automated exclusion.
- Provide manager correction/review paths and preserve prior runs after correction.

## Shortlist, interview, and communication

Shortlisting has a separate manager-controlled page and explicit API action. Only shortlisted candidates receive automatically prepared interview kits; the kits contain role-specific questions and evidence prompts. Managers can request more questions. Each project configures its interview stages and feedback schema.

Gmail invitations require a manager-initiated action, project authorization, explicit approval, idempotency key, and audit result. AI may draft but cannot send by itself. Click-to-call may hand off to a userâ€™s `tel:` handler or an approved provider; AI may prepare a call brief but cannot place calls autonomously.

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
  APPLICATION_PROFILE_SNAPSHOT ||--o{ PROFILE_SNAPSHOT_DOCUMENT : cites
  APPLICATION_DOCUMENT ||--o{ PROFILE_SNAPSHOT_DOCUMENT : referenced_by
  RECRUITMENT_PROJECT ||--o{ APPLICATION_IMPORT_SESSION : stages
  APPLICATION_IMPORT_SESSION ||--o{ APPLICATION_IMPORT_RECORD : contains
  APPLICATION_IMPORT_RECORD o|--o| APPLICATION : confirmed_as
  APPLICATION ||--o{ APPLICATION_STATUS_HISTORY : records
  APPLICATION ||--o{ APPLICATION_NOTE : contains_notes
  APPLICATION_NOTE ||--o{ APPLICATION_NOTE_REVISION : preserves_edits
  APPLICATION ||--o{ CANDIDATE_DUPLICATE_SUGGESTION : suggests
  CANDIDATE ||--o{ CANDIDATE_DUPLICATE_SUGGESTION : current_identity
  CANDIDATE ||--o{ CANDIDATE_DUPLICATE_SUGGESTION : possible_identity
  APPLICATION ||--o{ EVALUATION_RUN : future_evaluation
  APPLICATION_PROFILE_SNAPSHOT ||--o{ EVALUATION_RUN : evaluated_profile_version
  RECRUITMENT_PROJECT ||--o{ INTERVIEW_STAGE : future_configuration
  APPLICATION ||--o{ INTERVIEW : future_interview
  APPLICATION ||--o{ COMMUNICATION : future_communication
```

The 21 entities currently implemented in `server/db/schema/` include the identity/session/audit tables, projects and memberships, reusable tenant-scoped candidates, applications, application documents/questions/answers/profile snapshots, project configuration versions, private import sessions/records, application notes/revisions, status history, and candidate duplicate suggestions. One candidate may have multiple applications. Each application belongs to exactly one candidate identity and one recruitment project. Resumes, answers, source information, manager notes, profile snapshots, status, and status history are attached to the relevant application. Evaluation runs are not implemented yet; when added, each run must reference the application and exact profile snapshot/version it evaluated. Do not delete or overwrite historical application/evaluation records.

A public project has an opaque UUID public identifier separate from its internal project ID. Current configuration is a structured JSONB value; every saved configuration/question change appends an immutable `project_configuration_versions` snapshot containing the relevant question text/type/options. Each application records the configuration version presented when it was submitted/imported. The current question rows can be edited or archived without changing answer snapshots. Idempotency key/checksum fields are scoped to tenant and project.

Candidate email and phone are normalized inside the tenant for conservative exact-match suggestions. Duplicate suggestions store the two identities, application/project, match signal, review status, and reviewer. Confirming a suggestion reassigns only that application's candidate reference; it never deletes/merges candidate rows or moves application-owned data. A candidate cannot have two applications for the same project. Duplicate detection never rejects or prevents a new cross-project application.

Organizations have unique lowercase URL slugs and explicit active/suspended/closed status. User email is globally unique and stored in lowercase; users are separate from organization membership so one user may join multiple organizations. Organization roles (`owner`, `admin`, `manager`) live on memberships. A project creator must be an organization member. The database allows the creator's initial project-manager membership only during project creation; a trigger rejects self-grants and self-promotion after that point. Other project role assignments require owner/admin authorization and an active target organization membership. Organization membership does not automatically grant access to every project.

All foreign keys use `ON DELETE RESTRICT` and `ON UPDATE RESTRICT`; physical deletion cannot cascade away application history. Project archive/close, membership removal, question archive, and import cancellation are lifecycle operations. Document, answer, profile snapshot, snapshot-document, configuration-version, status-history, note-revision, and audit updates/deletes are rejected by database triggers. Current manager notes remain editable but every edit stores the prior body in an immutable revision row. `created_at`/`updated_at` are timezone-aware. Define approved retention, deletion, legal-hold, and production recovery policies before production.
### Phase 2C application records and storage

`application_documents` stores metadata only: tenant/application, document type, display filename, opaque storage key, PDF MIME type, byte count, lowercase SHA-256, optional uploading organization member, and creation time. Each new submission receives a new document record and storage key; bytes never enter PostgreSQL. `application_questions` belongs to one tenant/project with unique display order and type-specific options; Zod 4 validates the question contract. `application_answers` carries redundant organization/project keys so composite FKs ensure its application and question share both scopes. It records the exact question wording/type and JSONB answer value; absence is represented by no answer row; required public question answers reject empty strings and empty choice selections at the API boundary. The current schema allows one immutable current answer per application/question; revisions are intentionally deferred until an append-only answer-revision contract is designed.

`application_profile_snapshots` is immutable and versioned per application. Its Zod 4 `profileData` contract separates `extractedClaims`, `verifiedFacts`, `inferences`, `missingEvidence`, and `uncertainty`. Claims/facts/inferences require evidence references (document or answer, with optional page, section, and text span). `application_profile_snapshot_documents` normalizes source-document IDs and uses composite FKs to prevent cross-application references. This phase defines validation and persistence only; it does not extract or generate profile data.

`FileStorageProvider` in `server/storage/types.ts` defines `put`, `get`, `delete`, `exists`, and `getMetadata`; `LocalFileStorage` is the Windows development adapter. The default root is `%LOCALAPPDATA%\ResumeMountain\files`, outside the repository and public frontend. `LOCAL_STORAGE_ROOT` can override it only with an absolute path outside the repository. Uploads accept PDF extension, optional claimed MIME `application/pdf`, and a `%PDF-` content signature; the browser MIME is never sufficient. Empty files, mismatches, invalid names and sizes above `MAX_DOCUMENT_SIZE_BYTES` are rejected. Names are sanitized display metadata only. Opaque UUID keys, path containment checks, private directory/file modes, exclusive staging, SHA-256 calculation, and same-volume atomic hard-link publication protect against path traversal and overwrites. Failed writes remove staging/partial objects. Reads verify the stored checksum before returning a stream; internal paths and OS errors are not exposed. Phase 3 adds authorized upload/download and persists each object key/checksum with its application document metadata.

The local adapter is a single-machine development store, not backup or durable production object storage. Restrict filesystem access to the application account, back up separately, and establish malware scanning, retention/deletion, legal hold, encryption-at-rest and operational recovery before production. Uploaded bytes remain untrusted and are never executed, parsed, OCRed, or passed to Eve in Phase 2C. `delete` is an infrastructure primitive for controlled retention/orphan cleanup; it is not exposed as a manager or browser operation.

Eveâ€™s workflow world stores execution state separately from product data. Locally, use Eveâ€™s documented local world for durable `eve start` verification, or the Postgres world against local PostgreSQL when configured. Keep workflow tables, credentials, pool sizing, backups and retention separate from product tables even if they share one local server. Production workflow world and hosting are deferred to final release.

## Database and background processing

Phase 2A adds `server/db/config.ts`, `client.ts`, `health-check.ts`, and `runtime.ts`. Phase 2B adds identity/recruitment tables; Phase 2C adds application documents, questions, answers, profile snapshots, and normalized snapshot-document references; Phase 2D adds persistent sessions and immutable audit events; Phase 3 adds versioned project configuration, import sessions/records, application notes/revisions, status history, and duplicate suggestions. Migrations `0000_powerful_james_howlett.sql` through `0005_large_vanisher.sql` establish the schema and PostgreSQL guards, including tenant-scoped audit resources and immutable Phase 3 history. `drizzle.config.ts` uses server-only `DATABASE_URL`; migrations are generated, reviewed, checked, and applied explicitly. PostgreSQL runs in local Docker Compose with a persistent named volume bound to loopback. Never migrate automatically on API startup or use `drizzle-kit push`.

The runtime lazily initializes one bounded `pg` pool and one typed Drizzle client on API startup. Pool maximum and idle, connect, query and statement timeouts are environment-configurable and validated. On SIGINT/SIGTERM, the HTTP server closes before the pool is drained. Configuration failures are logged using variable names only; connectivity and pool logs omit connection strings, SQL and passwords. Route/database calls should use the shared Drizzle client. Future domain services must wrap related writes and audit records in `db.transaction(async tx => ...)`; propagate failures so the transaction rolls back. Keep external side effects outside open DB transactions and use explicit idempotency/outbox patterns when added.

`npm run db:seed:local` is the explicit development-only identity bootstrap. `npm run db:sessions:cleanup` manually removes expired session rows; there is no cleanup worker. `npm run test:api` uses Node built-in tests for API/auth, storage, rate-limit, and Zod contract behavior. `npm run test:db` runs PostgreSQL schema, authorization, persistence, and Phase 3 public/private intake integration tests when `DATABASE_URL` is set. Fixtures use unique IDs or a rolled-back transaction; they never truncate shared tables or remove the Docker volume. Apply migrations and run `db:check`/`test:db` against both the existing development DB and a fresh temporary PostgreSQL 17 database. PostgreSQL is product source of truth; Eve durable workflow state remains separate. Redis/BullMQ is not used for Phase 3 intake.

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
3. Parser/OCR and malware scanning vendors, supported formats, limits, and correction UX.
4. Rubric semantics, weighting, missing-data behavior, reviewer disagreement and fairness-monitoring approach.
5. Duplicate matching thresholds and manager resolution rules.
6. Google OAuth account model/scopes/token storage, invitation templates and failure recovery.
7. `tel:` handoff or phone provider.
8. Data and audit retention/deletion, model data-processing settings, and demographic monitoring policy.
9. Whether independent OCR/ingestion processing warrants BullMQ.
10. Production hosting, production infrastructure, and production provider choices; explicitly defer these until final release after local completion and verification.
