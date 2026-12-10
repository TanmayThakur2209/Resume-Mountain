# Resume Mountain Architecture

**Status:** Proposed technical foundation. Development and verification will happen locally on Windows first, using Node.js 26 and npm. Production deployment, production infrastructure, and hosting selection are deferred until the final release phase, after the application is complete and verified. Authentication, OAuth ownership, queue scope, and parsing providers remain modular decisions to confirm before implementation.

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

The application API/domain services own authentication, authorization, transactions, candidate/project state, deterministic scoring, external effects, and the source of truth. Eve coordinates model work, approvals, and resumable agent activity. Eve session history is not the hiring-domain audit log. During local development, the TypeScript API runs as a separate local service; Vite proxies browser API requests and Eve's `/eve/` routes so the browser uses local origins. The adapter interfaces isolate authentication, database access, file storage, and integrations so production providers can be introduced later without changing product workflows.

## Windows-first local development

The primary development environment is Windows with PowerShell, Node.js 26, npm, local PostgreSQL, and local filesystem storage. Do not select or configure a production host in Phase 0. Complete the product and verify it locally before considering production infrastructure in the final release phase.

### Local services and provider abstractions

- **Frontend:** React + TypeScript + Vite on loopback. Vite proxies requests to the local TypeScript API and Eve runtime. Use `eve/vite` where the installed Eve 1.10 integration fits; confirm exact middleware/routing setup from installed docs when authoring.
- **Backend:** TypeScript Node API/domain services, separate from UI and agent prompts. Run locally beside Eve. The API owns auth, authorization, transactions, persistence and integrations.
- **Database:** local PostgreSQL; Drizzle owns app schema and migrations. Eve durable workflow storage uses its documented local workflow world by default, or a separately configured local PostgreSQL workflow world when durable database-backed workflow verification is needed. Keep Eve workflow data logically distinct from application tables.
- **File storage:** define a `FileStorageProvider` interface and use a `LocalFileStorage` adapter rooted inside the local project data directory (outside source control). Store only keys and metadata in Postgres. Keep a future S3-compatible adapter behind the same interface.
- **Authentication:** use a local development auth adapter/seeded test identities behind the same server-side auth interface used by future providers. Never treat a client-provided tenant ID as authorization.
- **Integrations:** make parser/OCR and Gmail/phone integrations provider adapters. Local mode can use fixtures/mock adapters and must show unconfigured status instead of attempting external actions.

### Environment variable names

Keep local configuration in an ignored `.env.local` (or the established ignored local env file). Commit only an example containing names and descriptions, no credentials or real connection values. Names to define as the modules are added:

| Variable | Local purpose |
|---|---|
| `NODE_ENV` | Set to development locally. |
| `APP_BASE_URL` | Local browser origin. |
| `API_PORT` | Local TypeScript API port. |
| `DATABASE_URL` | Local PostgreSQL connection used by the application/Drizzle. |
| `WORKFLOW_POSTGRES_URL` | Optional local PostgreSQL URL if Eve is configured with the Postgres workflow world; otherwise leave unset and use the documented local world. |
| `STORAGE_PROVIDER` | `local` for Windows development; future adapter selection is configuration-driven. |
| `LOCAL_STORAGE_ROOT` | Local resume/object directory, excluded from source control. |
| `AUTH_PROVIDER` | Local auth adapter selection. |
| `SESSION_SECRET` | Local-only secret used by the selected session implementation. |
| `AI_GATEWAY_API_KEY` / `OPENAI_API_KEY` | Optional local model credentials, depending on the selected Eve model route. |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI` | Optional Gmail OAuth configuration; omit when using a fixture adapter. |
| `RESUME_PARSER_PROVIDER`, `RESUME_PARSER_API_KEY` | Optional parser/OCR adapter and credential. |
| `S3_ENDPOINT`, `S3_BUCKET`, `S3_REGION`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | Future S3-compatible provider settings; not required for local filesystem storage. |

Never place secret values in these docs, source control, browser-exposed `VITE_*` variables, prompts, or logs. Local storage paths and credentials remain machine-specific.

### PowerShell setup and run commands

The project currently has the Eve starter scripts only. Frontend/API/database scripts below are planned for Phase 1/2 and become runnable only after those modules are approved and created.

```powershell
# Confirm the supported local runtime.
node --version # v26.x
npm --version

# Start the installed local PostgreSQL Windows service (inspect the service name first).
Get-Service *postgres*
$pgServiceName = Get-Service *postgres* | Select-Object -First 1 -ExpandProperty Name
Start-Service -Name $pgServiceName

# Install only after implementation approval and dependency changes are committed.
npm ci

# Copy the example locally, then enter machine-specific values in the ignored file.
Copy-Item .env.local.example .env.local
notepad .env.local

# Terminal 1: existing Eve development TUI/server.
npm run dev

# Terminal 2: planned Vite dev server; Eve routes are proxied locally after eveVite is configured.
npm exec -- vite --host 127.0.0.1

# Terminal 3: planned TypeScript API dev script (not present in the starter yet).
npm run dev:api

# Planned local database migration and seed scripts (not present until Phase 2).
npm run db:migrate
npm run db:seed
```

For durable-workflow verification, use local Eve development for authoring and interaction tests, then run the built agent with Eve's local durable world using `npm run build` and `npm run start` (the existing scripts map to `eve build` and `eve start`). Verify recovery by interrupting and restarting the local process with its `.eve/.workflow-data` intact. If the Postgres workflow world is selected for local verification, bootstrap its documented schema against local PostgreSQL and set `WORKFLOW_POSTGRES_URL`; do not use production services for local development.

### React client

React owns public application and manager screens: project setup, job criteria/forms, private upload, candidate review, a separate shortlist page, interview stages, feedback, and settings. Use Eve’s React client for agent session streaming and approval UI. Use authenticated application APIs for ordinary CRUD and sensitive state changes.

Visual direction: warm off-white surfaces, muted sage and beige, rounded cards, narrow dotted sidebar, clean typography, monospaced microcopy, restrained animation, spacious premium SaaS dashboard, and original Resume Mountain branding/illustrations. Do not copy WeekSync branding or assets. The linked page was unavailable for direct inspection during the earlier inspection; this description is the available reference.

### Backend and Eve boundaries

Proposed boundaries (not created yet): `server/routes/` for HTTP handlers; `server/auth/` for tenant/project authorization; `server/services/` for recruitment domain operations; `server/integrations/` for storage, parser/OCR, Google OAuth/Gmail, and optional phone services; `shared/schemas/` for Zod contracts; `db/schema/` and `db/migrations/` for Drizzle data definitions.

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

1. Authentication provider, tenant model, roles and project permissions; define a local auth adapter first.
2. Local PostgreSQL service/version, migration strategy, and workflow-world schema/retention boundaries.
4. Parser/OCR and malware scanning vendors, supported formats, limits, and correction UX.
5. Rubric semantics, weighting, missing-data behavior, reviewer disagreement and fairness-monitoring approach.
6. Duplicate matching thresholds and manager resolution rules.
7. Google OAuth account model/scopes/token storage, invitation templates and failure recovery.
8. `tel:` handoff or phone provider.
9. Data and audit retention/deletion, model data-processing settings, and demographic monitoring policy.
10. Whether independent OCR/ingestion processing warrants BullMQ.
11. Production hosting, production infrastructure, and production provider choices; explicitly defer these until final release after local completion and verification.
