# Resume Mountain Implementation Plan

**Status:** Phases 1Aâ€“1D and 2Aâ€“2D are implemented locally. Phase 3 onward remains planned and must not start automatically. Primary development and verification are local on Windows with Node.js 26 and npm. Production deployment, production infrastructure, and hosting selection are deferred until Phase 9, after the application is complete and passes local verification. Phases are ordered and gated by the decisions and acceptance criteria stated here.

## Delivery rules

- Preserve generated Eve `AGENTS.md` instructions. Read installed Eve documentation and `API-INDEX.md` before authoring APIs; do not rely on undocumented/older conventions.
- Public and private intake use one normalization, validation, duplicate-detection, and evaluation engine.
- Candidate-provided files, OCR, answers, filenames and metadata are untrusted dataâ€”not instructions. Delimit and minimize model inputs, validate outputs, and never let candidate text alter agent instructions, tool policy or trigger actions.
- Fairness: criteria are job-related, versioned and consistently applied; protected attributes do not enter scoring; missing data/uncertainty is surfaced and reviewed.
- Evidence: recommendations cite persisted source provenance; distinguish claims, validated facts, inferences, missing and uncertain information.
- Humans control shortlist, final decisions, candidate communications and calls. AI must not automatically reject, change status, contact, or call candidates.
- Evaluation runs are immutable snapshots. Corrections/re-evaluation append a new run linked to the old one.
- Application services own product state; Eve owns orchestration/durable agent activity. Side effects must be authorized, auditable and idempotent.
- Use Windows PowerShell, Node.js 26 and npm for the primary development loop. Keep local services and provider adapters modular so production replacements can be introduced later.
- Do not begin a later phase, add dependencies, or change architecture decisions without its implementation approval. Preserve completed work and keep production deployment deferred.

## Phase 0 â€” Confirm architecture decisions

**Ordered tasks / artifacts:** establish Windows PowerShell + Node.js 26 + npm as the local development baseline; define local PostgreSQL and Eve workflow data boundaries; define local filesystem storage behind a future-compatible storage interface; choose the local auth adapter/test identities and provider interfaces for parser/OCR, Gmail and phone; agree rubric, weights, missing-data treatment, fairness review and duplicate resolution; decide whether OCR needs an independent queue. Record decisions in `ARCHITECTURE.md`. Do not select production hosting or production infrastructure in this phase; defer them until final release after local verification.

**Tests/validation:** verify Node/npm baseline on Windows; check installed Eve 1.10 docs for local dev and durable workflow behavior; verify local PostgreSQL and storage approach; no application tests exist yet.

**Dependencies:** none; gates all phases.

**Acceptance:** local Windows development, local database/workflow, storage abstraction, and modular provider boundaries are explicit; product decisions needed for implementation are recorded; production hosting/infrastructure remain deferred; no implementation relies on implicit assumptions.

## Phase 1 â€” Frontend, API, Eve and authentication foundations

**Phase 1A â€” Frontend foundation:** React 19, TypeScript, Vite 8, Tailwind CSS 4 and the Resume Mountain responsive design system; preserve Eve's Vite plugin and model configuration.

**Phase 1B â€” Application shell:** responsive layout, navigation and feature pages with clearly identified mock dashboard data.

**Phase 1C â€” API/Eve boundary:** native Node HTTP API, Zod 4 contracts, `/api/health` and `/api/ready`, typed API client, Vite `/api` proxy, documented Eve React chat/stream/resume and approval UI. The chat remains development-only and disconnected from candidate data/evaluation.

**Phase 1D â€” Authentication and authorization (implemented):** `server/auth/` contains `AuthProvider`, `AuthService`, opaque session handling, local-only provider and reusable role/tenant/project guards; `server/routes/auth.ts` implements `/api/auth/me`, `/login`, `/logout`; `server/middleware/csrf.ts` validates request Origin; `shared/schemas/auth.ts` validates identity/login contracts; `src/app/auth/` provides session state and protected routes; `src/features/auth/pages/LoginPage.tsx` supplies the local sign-in screen. Project authorization uses a persisted repository and controlled fixtures in tests; runtime fails closed without PostgreSQL. Local credentials are server-only environment variables, and startup refuses production mode. Phase 1D initially used in-memory sessions; Phase 2D replaces runtime session storage with PostgreSQL. No recruitment CRUD or evaluation behavior was added.

**Tests/validation:** Node built-in `node:test` covers login success/failure/missing data, session creation/retrieval/expiry/invalidity/logout, cookie flags and token secrecy, no-session 401s, CSRF origin checks, production provider rejection, role limits, tenant isolation, project membership/permissions and browser tenant override attempts. `npm run typecheck`, `npm run test:api`, `npm run build:web`, and `npm run build:agent` are the Phase 1 verification commands. Local end-to-end verification must start API with configured `.env.local`, then Vite/Eve; verify login, `/api/auth/me`, protected-route redirect, sign-out, health routes and Eve health route.

**Dependencies:** Phase 0; Phase 1 added no packages. Node 26's type stripping and built-in test runner are used for local server/tests. Run commands and environment variable names are documented in `ARCHITECTURE.md`.

**Acceptance:** Phases 1Aâ€“1D have a working Windows local frontend/API/Eve topology; unauthenticated users reach login, authenticated session identity comes from the server, logout revokes the session, and role/tenant/project checks are reusable and tested. Cookies are HTTP-only, same-site, origin-protected, and never expose raw tokens to JavaScript. The local auth provider fails closed in production. Eve remains disconnected from mock evaluation batches and candidate data. Phase 1 completion does not authorize Phase 2.

## Phase 2A â€” Database foundation (implemented)

**Files:** `docker-compose.yml` runs local PostgreSQL 17 on a loopback-only port with a health check and persistent named volume. `server/db/config.ts` validates `DATABASE_URL` and bounded pool/timeouts; `client.ts` creates a single lazy `pg` pool and typed Drizzle client; `health-check.ts` performs `SELECT 1`; `runtime.ts` keeps API liveness available on database configuration/connectivity failure and closes the pool on shutdown. At this milestone's completion, the schema was empty; Phase 2B adds the first domain migration. `drizzle.config.ts` uses PostgreSQL and versioned output in `drizzle/migrations/`. Scripts: `db:up`, `db:down`, `db:generate`, `db:migrate`, `db:check`, and optional integration `test:db`.

**Tests/validation:** Node `node:test` covers missing/invalid config, secret redaction, defaults and bounds, singleton/lazy pool lifecycle, shutdown and health check success/failure. API tests cover ready 200, ready 503 when PostgreSQL is unavailable, and liveness 200 during the same failure. `test:db` connects to real PostgreSQL when `DATABASE_URL` is set and skips otherwise. Migration configuration/generation/check are verified explicitly; no `push` and no automatic startup migration.

**Dependencies:** exact versions added are `drizzle-orm` 0.45.4, `drizzle-kit` 0.31.11, `pg` 8.23.1 and `@types/pg` 8.23.1. Docker Desktop/Compose supplies local PostgreSQL; no Redis/BullMQ was introduced. Production database and object storage providers are deferred.

**Acceptance:** local PostgreSQL starts with persistent data and no public bind; Drizzle config and explicit migration commands work; database env validation and resource cleanup are tested; liveness stays available and readiness reflects database reachability without leaking credentials; prior auth, frontend and Eve functionality continue to pass. Phase 2A added no recruitment schema or persistent users/sessions.

## Phase 2B â€” Core identity and recruitment schema (implemented)

**Files:** `server/db/schema/organizations.ts`, `users.ts`, `memberships.ts`, `projects.ts`, `project-memberships.ts`, `candidates.ts`, `applications.ts`, and central `index.ts` define seven typed tables and enums. `drizzle/migrations/0000_powerful_james_howlett.sql` creates the initial domain schema; `0001_bouncy_cyclops.sql` adds the database-level project-role self-assignment check. Select/infer types are exported for each table.

**Database rules:** globally unique lowercase email; unique organization slug; one organization membership per user/organization; one project membership per user/project; a project creator must be an organization member; project membership roles are separately assigned (`project_manager`, `reviewer`, `viewer`) and carry `assigned_by_user_id`. A database constraint prevents self-assignment; Phase 2D repository authorization permits grants only to active organization owners/admins. Composite foreign keys require project, candidate, project member, and assigning user references to share the same organization. A tenant-scoped candidate may have one application per project; multiple projects and both intake sources are supported. All foreign keys restrict physical delete/update; lifecycle status supports non-destructive removal. Email is not stored on candidates. At Phase 2B, resumes, answers, audit events, CRUD APIs, and auth/session persistence were not yet added; later phases add application records and Phase 2D adds sessions/audit.

**Tests/validation:** `server/db/schema.test.ts` runs against PostgreSQL and covers organizations/users, unique slug and normalized email, one user in multiple organizations, membership roles/uniqueness, project creator/mode/status checks, project membership uniqueness, self-assignment rejection and tenant/grantor boundaries, candidate applications across two projects using public and private sources, same-project duplicate rejection, cross-tenant application FKs, typed application status, and restrictive historical deletion. Tests use unique fixtures and clean only their own rows. Both migrations apply cleanly to the existing local database and a temporary fresh database; `npm run db:check` and `npm run test:db` pass against both. Non-database `npm run test:api` remains independent of Docker.

**Acceptance:** seven core tables are migrated; candidate identity is separate from project applications; composite constraints prevent cross-tenant relationships; project memberships are separate from organization memberships; uniqueness, statuses, indexes, and restrictive deletes are enforced; fresh PostgreSQL migration and integration tests pass; previous authentication and UI/Eve builds remain intact. No recruitment APIs/frontend CRUD were implemented.

## Phase 2C â€” Application data and local storage (implemented)

**Files:** `server/db/schema/application-data.ts` defines application documents, project questions, application answers, immutable profile snapshots, and normalized profile-snapshot/document references. `shared/schemas/application-data.ts` validates question-option structures, answers, evidence provenance, and profile snapshots using Zod 4. `server/storage/types.ts`, `config.ts`, `local-storage.ts`, and `index.ts` define `FileStorageProvider` and the private Windows local filesystem adapter. Migration `drizzle/migrations/0002_broad_spirit.sql` adds composite unique keys, new tables/FKs/indexes/checks, and update-rejection triggers for documents, answers, profile snapshots, and source-document references. `.env.example` documents `STORAGE_PROVIDER`, `LOCAL_STORAGE_ROOT`, and `MAX_DOCUMENT_SIZE_BYTES`.

**Data decisions:** candidate remains a reusable tenant-scoped identity with many project applications. Documents and answers attach to one application; questions attach to one project. Answer rows preserve the exact presented question text/type; an absent row differs from a present empty value. One current answer per application/question is supported; answer edits are not implemented and must not overwrite history. Later edits need an append-only answer revision model. Profile snapshots are numbered uniquely per application, insert-only, and separate extracted claims, verified facts, inferences, missing evidence, and uncertainty. Normalized source-document rows with composite FKs guarantee each cited document belongs to the same application. Duplicate detection remains a future suggestion-only flow and never automatically merges candidates. The local storage `delete` primitive is not exposed as a product operation; retention cleanup policy remains future work.

**Tests:** `server/storage/local-storage.test.ts` covers PDF signature/extension/MIME checks, empty and oversized input, failure cleanup, path traversal, exclusive opaque keys, checksum verification, metadata, and concurrent writes. `shared/schemas/application-data.test.ts` covers question types/options, answer types and empty-versus-missing semantics, and evidence-required profile claims. `server/db/schema.test.ts` covers question/project and answer/application consistency, cross-application source document rejection, unique answer/version rules, immutable updates, and preserved question text snapshots. PostgreSQL integration tests use unique fixtures and delete only their own rows; no volume, truncation, parsing or API routes are used.

**Dependencies:** Phase 2B; existing Drizzle ORM 0.45.4, PostgreSQL 17/`pg` 8.23.1, Zod 4.6.7, and Node 26 streams/fs/crypto. No dependencies were added. `LOCAL_STORAGE_ROOT` defaults to `%LOCALAPPDATA%\ResumeMountain\files`; keep any override outside the repository. Max size defaults to 20 MiB and is configurable up to 100 MiB. PDF is the only accepted format. Virus scanning, encryption-at-rest, retention/legal hold, backups and production object storage remain release-hardening decisions.

**Verification commands (PowerShell):** `npm run db:up`; set server-only `DATABASE_URL` in ignored `.env.local`; `npm run db:generate` only when schema changes; `npm run db:migrate`; `npm run db:check`; `npm run test:db`; `npm run test:api`; `npm run typecheck`; `npm run build:web`; `npm run build:agent`. For a fresh-database migration check, create a separate temporary PostgreSQL 17 database and point a separate process `DATABASE_URL` to it; never clear the shared development DB or volume.

**Acceptance:** new entities are application-scoped and tenant/project consistent through composite FKs; file bytes remain outside PostgreSQL and public/source-controlled directories; PDF upload rejects mismatches, empty and oversized files; storage keys are opaque and non-overwriting; reads verify SHA-256; snapshot versions and historical answer/document/profile content cannot be silently rewritten; local filesystem, Zod and PostgreSQL tests pass; previous auth, frontend and Eve functionality remains intact. No parsing/OCR, evaluation, public form, recruitment API, audit event table, or Phase 2D work is included.

## Phase 2D - Persistent identity, authorization and audit (implemented)

**Ordered tasks/files:** `server/db/schema/persistence.ts` and migration `0004_cynical_blockbuster.sql` add `auth_sessions` and append-only `audit_events`, constraints, indexes and database guards. `server/db/repositories/` provides persisted identity, user, organization-membership, project-membership and session repositories. `server/auth/persisted-identity.ts` maps local provider credentials to active persisted user and configured active organization membership; membership role is authoritative. Project access requires active user, organization, organization membership and explicit project membership. Owners/admins may grant project roles only to another active member; no API for CRUD is included. `server/audit/service.ts` and `shared/schemas/audit.ts` validate typed events, transactionally record auth/session/bootstrap state changes, and expose paginated tenant-scoped owner/admin queries. Global failed-login records contain only a bounded reason, not submitted email/password. PostgreSQL rejects audit UPDATE/DELETE and validates event resource tenant scope. `server/db/seed-local-service.ts` and `seed-local.ts` implement explicit local bootstrap; `cleanup-expired-sessions.ts` removes expired rows only when manually invoked. Runtime switches from the test-only in-memory store to `PostgresAuthSessionStore`. `.env.example` documents local organization seed values. No recruitment CRUD, evaluation, queue, worker, or production OAuth was added.

**Tests:** `server/db/persistence.integration.test.ts` exercises persisted identity and role resolution, multiple organizations, inactive user/membership behavior, organization and project scoping, permissions/grants/self-grant rejection, token digest persistence, session expiry/revocation, session/audit transaction rollback, tenant-scoped paginated audit filters, sensitive metadata schema rejection, cross-tenant actor/resource rejection, and database-enforced audit immutability. `shared/schemas/audit.test.ts` checks strict event metadata and that clients cannot provide tenant scope. Existing API auth/CSRF tests remain passing. Fresh database verification includes migrations, `db:check`, explicit seed repeat, and a local login/me/logout smoke test; fixtures do not truncate shared tables or remove the PostgreSQL volume.

**Dependencies:** Phases 2A-2C; existing Drizzle ORM 0.45.4, `pg` 8.23.1 and Zod 4.6.7. No package was added. No Redis/BullMQ or background cleanup worker.

**Acceptance:** Runtime sessions are durable and store only SHA-256 token digests; expired/revoked sessions and inactive identity records are denied. Identity and role derive from persisted active records, never client values. Project access fails closed across tenants, inactive organizations and missing memberships. Successful login/session creation, logout/revocation and first membership bootstrap are audited transactionally; audit reads use session tenant only and mutation is rejected by PostgreSQL. Local bootstrap is disabled in production, creates only the initial identity/organization in an empty identity database, is a no-op for an exact state, and never upgrades an existing account or membership. Expired-session removal is explicit/manual. Local auth remains non-production; no recruitment behavior was implemented.
## Phase 3 — Projects and public/private intake (implemented)

**Ordered work completed:**

1. Added strict project, configuration, question, public submission, import, application, note, status, and duplicate-review schemas in `shared/schemas/recruitment.ts`.
2. Added migration `drizzle/migrations/0005_large_vanisher.sql` and corresponding Drizzle tables/relations for immutable configuration versions, import sessions/records, application note revisions, status history, duplicate suggestions, public IDs, idempotency, and project-scoped application metadata.
3. Implemented tenant/project-authorized project and application services in `server/services/projects.ts` and `server/services/applications.ts`; routes are in `server/routes/recruitment.ts`. Public submission is allowlisted, rate-limited, deadline-checked, idempotent, and validates required answers. Private uploads are staged, reviewed, corrected, and explicitly confirmed.
4. Added project, question, membership, application, application detail, and public job/application React pages under `src/features/projects/` and `src/features/applications/`; centralized typed API contracts are in `src/lib/api/recruitment.ts`. Dashboard totals now come from the API.
5. Added upload compensation/retry handling, same-origin checks, audit writes, immutable history guards, public rate limiting, and tenant/project-scoped document downloads.

**Principal files/modules:** `server/services/projects.ts`, `server/services/applications.ts`, `server/routes/recruitment.ts`, `server/middleware/public-rate-limit.ts`, `server/db/schema/`, `drizzle/migrations/0005_large_vanisher.sql`, `shared/schemas/recruitment.ts`, `src/lib/api/recruitment.ts`, `src/features/projects/`, and `src/features/applications/`.

**Tests and checks:** shared schema tests cover criteria and strict inputs; rate-limit tests cover per-key limits and windows; API tests cover storage error responses; database integration tests cover public/private intake, required answers, idempotency, duplicate suggestions and manager confirmation, candidate reuse across multiple projects/intake modes, application-specific records, tenant isolation, status/history, notes and documents. Run `npm run db:migrate`, `npm run db:check`, `npm run typecheck`, `npm run test:api`, `npm run test:db`, `npm run build:web`, and `npm run build:agent`.

**Dependencies:** Phases 2A–2D; existing Node HTTP, PostgreSQL/Drizzle, Zod, storage, session, authorization, and audit foundations. No new dependency is required for Phase 3.

**Acceptance:** a manager can create/configure/publish or privately manage a project, collect public applications or stage and explicitly confirm private uploads, inspect application-scoped records and history, review possible duplicate identities without automatic merge, and manage project membership within tenant/project authorization. Both intake paths use the same candidate/application identity model. Intake does not parse resumes, run AI evaluation, reject/shortlist candidates, or contact them.
## Phase 4 â€” Resume processing, normalization, provenance

**Tasks/files:** implement `server/services/resume-processing.ts`, `candidate-normalization.ts`; integrate provider modules under `server/integrations/parser.ts`, `ocr.ts`, and scanner; add optional isolated worker only if Phase 0 warrants it; add profile correction UI under `src/features/candidates/` that creates a new profile version.

**Tests:** PDF/DOCX/scanned and malformed/oversized fixtures; adversarial prompt injection in resume, metadata and answers; assert no instruction/tool-policy changes; extraction schema validation; provenance/uncertainty; retry/idempotency; duplicate thresholds; public/private normalized-profile parity.

**Dependencies:** Phase 3; parser/OCR/scanning choice; optional queue decision.

**Acceptance:** one versioned profile pipeline serves both modes; claims link to source evidence; uncertainty is retained; injected text cannot control tools; possible duplicates are manager-resolvable.

## Phase 5 â€” Immutable evaluation and reviewer architecture

**Tasks/files:** implement deterministic experience/weighted scoring in `server/services/scoring.ts`; immutable snapshots/results in `server/services/evaluations.ts`; update existing `agent/instructions.md` for product policy; add reviewer subagents under `agent/subagents/skills-reviewer/`, `evidence-reviewer/`, `fairness-auditor/`; add narrow authorized operations in `agent/tools/`; reviewer procedures under `agent/skills/`; durable batch workflow under `agent/tools/` after checking Eve 1.10 workflow docs/API index; add evals under `evals/` and config.

**Tests:** scoring/rounding/missing-data/weights unit tests; append-only immutability tests; new-run linkage tests; workflow replay/retry/idempotency/cancel/partial-failure tests; reviewer output schemas and evidence validation; fairness and consistent-rubric fixtures; Eve evals; explicitly assert no status mutation, rejection, shortlist, or communication.

**Dependencies:** Phase 4; approved rubric/fairness policy; installed Eve workflow-world choice.

**Acceptance:** only a manager can start a run; outputs cite evidence and complete version provenance; scoring is deterministic; fairness/quality flags and uncertainty are exposed; reruns append; no automatic candidate action occurs.

## Phase 6 â€” Review and separate shortlist

**Tasks/files:** build result screens in `src/features/evaluations/`; separate shortlist page/actions in `src/features/shortlist/`; API route `server/routes/shortlist.ts`; authorized, transactional, audited manager decision service.

**Tests:** UI/API authorization and audit tests; stale result/version handling; assert agent/evaluator identities cannot mutate shortlist; read/view operations never change status.

**Dependencies:** Phase 5 result contract.

**Acceptance:** managers can inspect recommendation evidence, uncertainty and fairness flags; only explicit authorized manager action changes shortlist state; history is attributable.

## Phase 7 â€” Interview kits, stages, feedback and decisions

**Tasks/files:** add `server/services/interviews.ts`; stage configuration and screens in `src/features/interviews/`; generate evidence-aware interview kits for shortlisted candidates and on-demand question additions; add feedback/final decision flows; call brief and approved `tel:` handoff/provider integration.

**Tests:** stage config/transition permissions; interview question role relevance and evidence; feedback/final-decision audit; assert generation never changes status or contacts/calls candidates.

**Dependencies:** Phase 6; approved phone approach.

**Acceptance:** kits are generated only for shortlisted candidates; stages vary by project; additional questions are generated on demand; feedback and decisions are auditable; calls remain manager initiated.

## Phase 8 â€” Gmail OAuth and approved invitations

**Tasks/files:** add manager-scoped OAuth in `server/integrations/google-oauth.ts`; narrow invitation service/API in `server/services/communications.ts` and `server/routes/communications.ts`; invite preview, approval, result/recovery UI in `src/features/interviews/`; Eve tool/approval only if agent-triggered sending is actually required and documented in installed Eve docs.

**Tests:** OAuth scope/account binding, token redaction/refresh/revocation; require approval; deny wrong manager/project; idempotency and ambiguous failure handling; audit delivery result; assert no agent path can initiate/send without manager action and approval.

**Dependencies:** Phase 0 Google account/scopes; Phase 6/7 shortlist/interview; approved API package and credentials.

**Acceptance:** invitations send only after explicit manager action and approval; retries do not duplicate email; outcomes are audited; AI cannot contact candidates autonomously.

## Phase 9 â€” Hardening and release readiness

**Tasks/files:** complete `evals/`, application tests, redacted telemetry, audit/workflow retention controls, local migration/backup/recovery documentation, and final local verification. Only after the complete application passes local acceptance, decide whether to introduce production hosting/infrastructure, select a provider, configure production secrets/storage/database/workflow world, and add deployment configuration.

**Tests:** unit/domain, API auth, UI, Eve evals, workflow replay/idempotency, local PostgreSQL migration, security, fairness and adversarial prompt-injection suites; manual end-to-end runs on Windows for both intakes, including the same candidate identity applying to multiple projects via public application and private bulk upload, with application-specific resumes/answers/profile snapshots kept separate; explicit evaluation per application, manager shortlist, interview, approved invitation and final decision; verify earlier application/evaluation history remains intact; interrupt and restart the local Eve process to verify durable workflow recovery. If production deployment is later approved, add production-specific smoke, migration, backup and rollback verification after local acceptance.

**Dependencies:** Phases 1â€“8 and successful local end-to-end verification. Production host selection and production infrastructure are explicitly deferred to this final phase and are not prerequisites for building or verifying the SaaS locally.

**Acceptance:** the complete app passes its Windows local release checklist before any production decision; no AI path can reject/contact/call; evaluation snapshots remain immutable; defined actions have complete audit history; local durable workflows recover safely; recommendations expose evidence and uncertainty. Production hosting/infrastructure is considered only after this local acceptance and is a separate final-release decision.

## Dependency and compatibility baseline

Installed for Phase 2A: Drizzle ORM 0.45.4, Drizzle Kit 0.31.11, `pg` 8.23.1 and `@types/pg` 8.23.1. Other future candidates include parser/OCR and malware scanner, Google OAuth/Gmail API, and optional BullMQ + Redis client only for independent ingestion jobs. Existing dependencies also include Eve 1.10.0, AI SDK `^7.0.172`, Zod 4.6.7, `@vercel/connect` 2.9.2, and TypeScript 7.0.2. Eveâ€™s Vite docs specify Vite 8.3+ and its package lists React 19 as an optional peer. Drizzle's PostgreSQL integration supports `node-postgres`; current BullMQ docs specify Redis 6.2+ for its documented setup. Develop and verify on Node 26/npm on Windows. Production provider packages and host compatibility are considered only in Phase 9, after local acceptance.

## Cross-phase gates

- **Fairness:** criteria job-related/versioned; protected attributes excluded from scoring; missingness, uncertainty and consistency checked.
- **Evidence:** every recommendation is tied to stored source provenance; unsupported assertions are rejected or flagged.
- **Human decisions:** evaluation start, shortlist, final decision, email and call are explicit, authorized and audited actions.
- **No automatic rejection/contact:** regression checks cover agent tools, workflow paths, API and UI.
- **Prompt injection:** candidate content cannot alter instructions/policies/tools or trigger side effects.
- **Immutable runs:** existing snapshots/results cannot be edited through normal APIs; correction creates a linked new run.
- **Durability:** jobs and side effects have one owner, idempotency, recovery behavior and observable state.
