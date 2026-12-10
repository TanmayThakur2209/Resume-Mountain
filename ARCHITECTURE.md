# Resume Mountain Architecture

**Status:** Local-first technical foundation. Phases 1A–1D establish the React/Vite shell, Node API, Eve development connection, and local-only authentication/authorization foundation. Development and verification use Windows, Node.js 26, and npm. Production deployment, production infrastructure, and hosting selection remain deferred until the final release phase. Production authentication, OAuth ownership, queue scope, and parsing providers remain decisions for later phases.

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
- **Database:** local PostgreSQL; Drizzle owns app schema and migrations. Eve durable workflow storage uses its documented local workflow world by default, or a separately configured local PostgreSQL workflow world when durable database-backed workflow verification is needed. Keep Eve workflow data logically distinct from application tables.
- **File storage:** define a `FileStorageProvider` interface and use a `LocalFileStorage` adapter rooted inside the local project data directory (outside source control). Store only keys and metadata in Postgres. Keep a future S3-compatible adapter behind the same interface.
- **Authentication:** a server-configured local development provider now implements the provider-neutral auth/session interfaces. Production auth is not implemented; never treat a client-provided tenant ID as authorization.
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
| `WORKFLOW_POSTGRES_URL` | Optional local PostgreSQL URL if Eve is configured with the Postgres workflow world; otherwise leave unset and use the documented local world. |
| `STORAGE_PROVIDER` | `local` for Windows development; future adapter selection is configuration-driven. |
| `LOCAL_STORAGE_ROOT` | Local resume/object directory, excluded from source control. |
| `AUTH_PROVIDER` | Required explicit value `local-development`; startup rejects missing/unsupported providers and refuses production mode. |
| `LOCAL_AUTH_EMAIL`, `LOCAL_AUTH_PASSWORD` | Required local sign-in credentials; password must be at least 12 characters. Keep only in ignored `.env.local`. |
| `LOCAL_AUTH_USER_ID`, `LOCAL_AUTH_TENANT_ID`, `LOCAL_AUTH_DISPLAY_NAME`, `LOCAL_AUTH_ROLE` | Required server-side local manager identity; role is `owner`, `admin`, or `manager`. The browser cannot choose these values. |
| `SESSION_TTL_SECONDS` | Optional session lifetime from 300 to 604800 seconds; defaults to 28800 seconds. |
| `AI_GATEWAY_API_KEY` / `OPENAI_API_KEY` | Optional local model credentials, depending on the selected Eve model route. |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI` | Optional Gmail OAuth configuration; omit when using a fixture adapter. |
| `RESUME_PARSER_PROVIDER`, `RESUME_PARSER_API_KEY` | Optional parser/OCR adapter and credential. |
| `S3_ENDPOINT`, `S3_BUCKET`, `S3_REGION`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | Future S3-compatible provider settings; not required for local filesystem storage. |

Never place secret values in these docs, source control, browser-exposed `VITE_*` variables, prompts, or logs. Local storage paths and credentials remain machine-specific.

### PowerShell setup and run commands

The frontend and API are now runnable locally. Configure the required local authentication variables in ignored `.env.local`; `npm run dev:api` validates them and fails closed if they are missing. Use two PowerShell terminals; `npm run dev` starts Vite and its Eve integration, and `npm run dev:api` starts the local API. The API reads `.env.local` with Node's `--env-file-if-exists` option. PostgreSQL is not part of this phase.

```powershell
# Confirm the supported local runtime.
node --version # v26.x
npm --version

# Configure ignored local API and development-login values; do not commit this file.
if (-not (Test-Path .env.local)) { New-Item -ItemType File .env.local | Out-Null }
notepad .env.local

# Set these names in .env.local (no values are supplied in this document):
# NODE_ENV, API_PORT, AUTH_PROVIDER, APP_BASE_URL
# LOCAL_AUTH_EMAIL, LOCAL_AUTH_PASSWORD, LOCAL_AUTH_USER_ID
# LOCAL_AUTH_TENANT_ID, LOCAL_AUTH_DISPLAY_NAME, LOCAL_AUTH_ROLE
# SESSION_TTL_SECONDS is optional.

# Terminal 1: API on 127.0.0.1:3001.
npm run dev:api

# Terminal 2: React/Vite on 127.0.0.1:5173, with Eve's local dev server/proxy.
npm run dev

# Verification commands in another terminal.
npm run typecheck
npm run test:api
npm run build:web
npm run build:agent

# Browser requests use the Vite origin; API is proxied locally.
Invoke-RestMethod http://127.0.0.1:5173/api/health
Invoke-RestMethod http://127.0.0.1:5173/api/ready
```

Open the Vite URL in a browser. The first visit redirects to `/login`; use the local credentials configured in `.env.local`. If Vite selects a port other than 5173, update `APP_BASE_URL` to that exact loopback origin and restart the API. Sign out from the top-right account control. Local credentials are never shipped to the browser.

For durable-workflow verification, use local Eve development for authoring and interaction tests, then run the built agent with Eve's local durable world using `npm run build` and `npm run start` (the existing scripts map to `eve build` and `eve start`). Verify recovery by interrupting and restarting the local process with its `.eve/.workflow-data` intact. If the Postgres workflow world is selected for local verification, bootstrap its documented schema against local PostgreSQL and set `WORKFLOW_POSTGRES_URL`; do not use production services for local development.

### React client

`src/lib/api/client.ts` provides the typed same-origin JSON client, credentials-included cookie requests, consistent `ApiClientError`, and abort/timeout handling; `src/lib/api/auth.ts` and `src/lib/api/health.ts` expose authentication and health calls. `src/app/auth/AuthProvider.tsx` loads identity from `/api/auth/me`, tracks loading/authenticated/unauthenticated/error states, and submits login/logout actions. `RequireAuth` protects the application shell and keeps an internal return destination; `/login` is outside the protected shell. The UI uses role and tenant values only as identity display data, never as its authorization decision. The Topbar displays the authenticated manager identity and a sign-out action. `src/features/evaluations/components/EveAgentPanel.tsx` remains a clearly labeled local development Eve chat, not a recruitment evaluation engine; it must not receive candidate information.

React owns public application and manager screens: project setup, job criteria/forms, private upload, candidate review, a separate shortlist page, interview stages, feedback, and settings. Use Eve’s React client for agent session streaming and approval UI. Use authenticated application APIs for ordinary CRUD and sensitive state changes.

Visual direction: warm off-white surfaces, muted sage and beige, rounded cards, narrow dotted sidebar, clean typography, monospaced microcopy, restrained animation, spacious premium SaaS dashboard, and original Resume Mountain branding/illustrations. Do not copy WeekSync branding or assets. The linked page was unavailable for direct inspection during the earlier inspection; this description is the available reference.

### Backend and Eve boundaries

Implemented API structure: `server/index.ts` validates configuration and starts the native Node HTTP service; `server/app.ts` owns request dispatch; `server/routes/health.ts` and `server/routes/auth.ts` implement health/readiness and local authentication; `server/middleware/` handles errors, request logging, and CSRF origin checks; `server/auth/` defines provider/session interfaces and the local-only provider, opaque session service, and reusable role/tenant/project authorization; `server/services/health-service.ts` builds service status; `server/lib/` contains Zod environment parsing, request validation, and typed API errors; `shared/schemas/` defines Zod 4 API/auth contracts; `shared/types/` exports inferred types. API responses use `{ ok: true, data }` or `{ ok: false, error: { code, message } }`. `GET /api/health` reports application, environment, and UTC server timestamp. `GET /api/ready` only reports process readiness. Authentication endpoints are detailed below. Unknown paths use the common error envelope. Node's built-in `node:test` covers backend and API client behavior without a test dependency. Recruitment CRUD, PostgreSQL persistence, and production auth are not implemented.

#### Authentication and authorization foundation (Phase 1D)

`AuthProvider` authenticates credentials; `AuthService` coordinates identity lookup and sessions; `AuthSessionStore` is a provider-neutral contract; `InMemoryAuthSessionStore` is explicitly local-development only. The local provider loads one manager identity and credential from server environment variables. Startup requires `AUTH_PROVIDER=local-development` and all identity/credential settings, validates them with Zod 4, and refuses `NODE_ENV=production`; no fallback production authentication exists. Validation errors report variable names but omit values.

Login creates a 256-bit cryptographically random opaque token. Only its SHA-256 digest is kept in the process-local session map. The raw token is sent only as `resume_mountain_session`, an `HttpOnly; SameSite=Lax; Path=/` cookie with `Max-Age`; `Secure` is added when the server is configured for production HTTPS. Session expiry is checked server-side. Logout revokes the session and clears the same cookie, including when already logged out. Cookies are not readable from JavaScript and credentials are not stored in localStorage/sessionStorage. Because sessions live only in process memory, API restarts sign out users and this implementation is not production-ready.

State-changing login/logout endpoints require an exact `Origin` match with the configured loopback `APP_BASE_URL` and reject cross-site Fetch Metadata. Vite proxying keeps browser requests same-origin; no permissive CORS policy or CSRF token is used. Future state-changing routes must use the reusable origin guard or a reviewed CSRF strategy.

| Endpoint | Behavior |
|---|---|
| `GET /api/auth/me` | Returns the session-derived manager identity, including `userId`, `tenantId`, `email`, `displayName`, `role`, and non-secret `sessionId`; unauthenticated/invalid/expired sessions return 401. |
| `POST /api/auth/login` | Zod-validates only `email` and `password`; returns generic 401 on invalid credentials; sets the HTTP-only cookie and returns identity, never the token. |
| `POST /api/auth/logout` | Requires same origin, revokes any current session, clears cookie, and returns success when repeated. |

`AuthorizationService` provides `requireRole`, `requireTenantAccess`, and `requireProjectAccess`; `requireAuthenticatedUser` resolves the cookie through the server-side session service. `TenantContext` is derived from the authenticated user. A request-supplied tenant ID can only be checked against that context and never changes it. Project authorization queries the `ProjectMembershipRepository` with the session tenant, project, and user IDs and checks a specific `view`, `manage`, or `evaluate` permission. No production or permanent in-memory project repository is provided; controlled test fixtures verify allow/deny behavior until Phase 2 persists memberships.

Before production, replace the local credential provider and in-memory session store with reviewed production providers, secure and rotate session secrets/keys as appropriate, define persistent user/tenant/project membership records, add operational protections such as login throttling, and review cookie/domain/HTTPS/CSRF settings. Do not run the local provider with production data or claim production authentication readiness.

#### Future Eve identity boundary

The Eve browser channel currently uses Eve's local-development auth path independently of the application session. No application user or candidate data is sent to Eve. For future evaluation, the browser must ask the application API to start work; the API validates the HTTP-only session, derives tenant/user/role from that session, authorizes project membership, and records the manager action. Only then may a server-side workflow/tool receive the scoped project/application IDs and minimum required, versioned profile/evidence snapshot. Eve tools must call application services that repeat tenant/project authorization and state checks. Never accept browser-supplied role, tenant, manager identity, or raw unrestricted database access as authorization. This Phase 1D does not wire evaluation into Eve.

#### Implemented API responses

```json
{"ok":true,"data":{"status":"ok","application":"Resume Mountain","environment":"development","timestamp":"2026-12-11T00:00:00.000Z"}}
{"ok":true,"data":{"status":"ready"}}
{"ok":false,"error":{"code":"not_found","message":"The requested API route was not found."}}
```

The timestamp is generated at request time. Future readiness checks should add dependencies only when those services are implemented; current readiness is process-only.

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

## Shared intake and normalization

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

Gmail invitations require a manager-initiated action, project authorization, explicit approval, idempotency key, and audit result. AI may draft but cannot send by itself. Click-to-call may hand off to a user’s `tel:` handler or an approved provider; AI may prepare a call brief but cannot place calls autonomously.

## Logical data model

```mermaid
erDiagram
  TENANT ||--o{ USER : contains
  TENANT ||--o{ PROJECT : owns
  PROJECT ||--o{ JOB_VERSION : defines
  PROJECT ||--o{ FORM_VERSION : publishes
  TENANT ||--o{ CANDIDATE : identifies
  CANDIDATE ||--o{ APPLICATION : submits
  FORM_VERSION ||--o{ APPLICATION : receives
  PROJECT ||--o{ APPLICATION : receives
  APPLICATION ||--o{ RESUME_SUBMISSION : contains
  APPLICATION ||--o{ QUESTIONNAIRE_ANSWER : contains
  APPLICATION ||--o{ APPLICATION_NOTE : contains
  APPLICATION ||--o{ PROFILE_VERSION : snapshots
  RESUME_SUBMISSION ||--o{ EVIDENCE_ITEM : supports
  APPLICATION ||--o{ EVALUATION_RUN : evaluated_by
  PROFILE_VERSION ||--o{ EVALUATION_RUN : evaluated_as
  EVALUATION_RUN ||--|{ EVALUATION_INPUT : snapshots
  EVALUATION_RUN ||--o{ REVIEW_RESULT : records
  REVIEW_RESULT ||--o{ EVIDENCE_CITATION : cites
  EVIDENCE_ITEM ||--o{ EVIDENCE_CITATION : referenced_by
  EVALUATION_RUN ||--o{ SCORE_RESULT : calculates
  APPLICATION ||--o{ SHORTLIST_ACTION : considered
  PROJECT ||--o{ INTERVIEW_STAGE : configures
  APPLICATION ||--o{ INTERVIEW : participates
  INTERVIEW ||--o{ INTERVIEW_KIT : prepares
  INTERVIEW ||--o{ INTERVIEW_FEEDBACK : receives
  APPLICATION ||--o{ COMMUNICATION : may_receive
  CANDIDATE ||--o{ POSSIBLE_IDENTITY_MATCH : source_candidate
  CANDIDATE ||--o{ POSSIBLE_IDENTITY_MATCH : possible_match
  USER ||--o{ DOMAIN_AUDIT_EVENT : performs
```

This is a logical model, not a finalized Drizzle schema. A `CANDIDATE` is a reusable identity unique within its tenant scope and can have applications to multiple projects. Each `APPLICATION` belongs to exactly one project and candidate. Resume submissions, questionnaire answers, notes, and profile snapshots are application-scoped, so applying to another project does not overwrite or leak application-specific information. Each evaluation run references the specific application and profile version it evaluated; its input snapshot also captures the relevant application, criteria and evidence versions. Preserve historical applications, submissions, answers, notes, profile snapshots, and evaluations when new applications or re-evaluations are created. Duplicate detection creates possible identity-match suggestions for review; it must never automatically merge candidate identities or application records. Resume binaries live in access-controlled S3-compatible storage; PostgreSQL stores object keys, hashes, scope, processing state, and provenance. Audit events record actor, action, entity, timestamp, reason, and relevant before/after references. Define retention, deletion, and legal-hold behavior before production.

Eve’s workflow world stores execution state separately from product data. Locally, use Eve’s documented local world for durable `eve start` verification, or the Postgres world against local PostgreSQL when configured. Keep workflow tables, credentials, pool sizing, backups and retention separate from product tables even if they share one local server. Production workflow world and hosting are deferred to final release.

## Database and background processing

PostgreSQL is the product source of truth. Use Drizzle for application schema/migrations. Eve’s durable workflow should own explicit evaluation batches and approval waits. Keep workflow run state distinct from domain records. Add Redis + BullMQ only for a separate ingestion/OCR workload when worker isolation, throughput, or provider behavior justifies it. Do not queue the same evaluation batch in both systems. If BullMQ is selected, define transactional dispatch/outbox, idempotency, retry/dead-letter behavior; PostgreSQL remains the source of truth.

## Inspected compatibility baseline

- Installed/locked Eve: 1.10.0; Eve package Node requirement `>=24`; project declares Node `26.x`.
- Eve 1.10 includes `eve/vite`, `eve/react`, and the documented typed tools, approvals, connections, hooks, subagents, evals, and workflow APIs. Its Vite guide requires Vite 8.3 or later; React 19 is an optional peer. [Eve Vite guide](https://eve.dev/docs/guides/frontend/vite)
- Installed: AI SDK `^7.0.172`, Zod `4.6.7`, `@vercel/connect` 2.9.2, TypeScript 7.0.2. React, Vite, Tailwind, Drizzle, PostgreSQL driver, storage SDK, Redis/BullMQ and Google API packages are absent.
- Drizzle supports PostgreSQL through `node-postgres` and `postgres.js`. [Drizzle PostgreSQL guide](https://orm.drizzle.team/docs/get-started-postgresql)
- Current BullMQ docs describe Redis 6.2+ for its documented setup. [BullMQ introduction](https://docs.bullmq.io/guide/introduction)
- Verify local compatibility against Windows, Node.js 26 and npm during implementation. No production host is required to build or verify locally; check host-specific compatibility only after selecting production hosting in the final release phase.

## Unresolved decisions

1. Production authentication provider and identity lifecycle; Phase 1D establishes the local provider and initial roles, while persistent tenant membership and project permissions are deferred to Phase 2.
2. Local PostgreSQL service/version, migration strategy, and workflow-world schema/retention boundaries.
4. Parser/OCR and malware scanning vendors, supported formats, limits, and correction UX.
5. Rubric semantics, weighting, missing-data behavior, reviewer disagreement and fairness-monitoring approach.
6. Duplicate matching thresholds and manager resolution rules.
7. Google OAuth account model/scopes/token storage, invitation templates and failure recovery.
8. `tel:` handoff or phone provider.
9. Data and audit retention/deletion, model data-processing settings, and demographic monitoring policy.
10. Whether independent OCR/ingestion processing warrants BullMQ.
11. Production hosting, production infrastructure, and production provider choices; explicitly defer these until final release after local completion and verification.
