# Resume Mountain Implementation Plan

**Status:** Proposed; implementation has not started. The paths below are proposed modules, not created files. Primary development and verification are local on Windows with Node.js 26 and npm. Production deployment, production infrastructure, and hosting selection are deferred until Phase 9, after the application is complete and passes local verification. Phases are ordered and gated by the decisions and acceptance criteria stated here.

## Delivery rules

- Preserve generated Eve `AGENTS.md` instructions. Read installed Eve documentation and `API-INDEX.md` before authoring APIs; do not rely on undocumented/older conventions.
- Public and private intake use one normalization, validation, duplicate-detection, and evaluation engine.
- Candidate-provided files, OCR, answers, filenames and metadata are untrusted data—not instructions. Delimit and minimize model inputs, validate outputs, and never let candidate text alter agent instructions, tool policy or trigger actions.
- Fairness: criteria are job-related, versioned and consistently applied; protected attributes do not enter scoring; missing data/uncertainty is surfaced and reviewed.
- Evidence: recommendations cite persisted source provenance; distinguish claims, validated facts, inferences, missing and uncertain information.
- Humans control shortlist, final decisions, candidate communications and calls. AI must not automatically reject, change status, contact, or call candidates.
- Evaluation runs are immutable snapshots. Corrections/re-evaluation append a new run linked to the old one.
- Application services own product state; Eve owns orchestration/durable agent activity. Side effects must be authorized, auditable and idempotent.
- Use Windows PowerShell, Node.js 26 and npm for the primary development loop. Keep local services and provider adapters modular so production replacements can be introduced later.
- Do not initialize the frontend, install dependencies, modify manifests or write application source until implementation approval.

## Phase 0 — Confirm architecture decisions

**Ordered tasks / artifacts:** establish Windows PowerShell + Node.js 26 + npm as the local development baseline; define local PostgreSQL and Eve workflow data boundaries; define local filesystem storage behind a future-compatible storage interface; choose the local auth adapter/test identities and provider interfaces for parser/OCR, Gmail and phone; agree rubric, weights, missing-data treatment, fairness review and duplicate resolution; decide whether OCR needs an independent queue. Record decisions in `ARCHITECTURE.md`. Do not select production hosting or production infrastructure in this phase; defer them until final release after local verification.

**Tests/validation:** verify Node/npm baseline on Windows; check installed Eve 1.10 docs for local dev and durable workflow behavior; verify local PostgreSQL and storage approach; no application tests exist yet.

**Dependencies:** none; gates all phases.

**Acceptance:** local Windows development, local database/workflow, storage abstraction, and modular provider boundaries are explicit; product decisions needed for implementation are recorded; production hosting/infrastructure remain deferred; no implementation relies on implicit assumptions.

## Phase 1 — Secure app and Eve foundation

**Tasks/files:** after approval, establish the Windows local developer loop; add `vite.config.ts`, `index.html`, `src/main.tsx`, `src/app/`, `src/styles/`; configure documented `eveVite()`/React integration; extend `tsconfig.json` includes; add the TypeScript Node API under `server/` with `server/routes/`, `server/auth/`, and shared schemas under `shared/schemas/`; wire Vite proxying to the local API and Eve routes. Add a local auth adapter and keep the authentication interface provider-neutral. Keep Eve module imports lean.

**Tests:** PowerShell runbook verification; typecheck/build; local frontend/API/Eve connectivity; auth tests for unauthenticated, wrong-tenant/project and role-limited access; schema tests; verify logs/tool outputs redact secrets and unnecessary candidate data.

**Dependencies:** Phase 0; approved React/Vite/local-auth dependencies. Local setup and run commands are documented in `ARCHITECTURE.md`; planned scripts `dev:api`, `db:migrate`, and `db:seed` are not present in the starter and must be added during implementation.

**Acceptance:** Windows local topology runs React/Vite, TypeScript API and Eve; Vite proxies local API/Eve routes; modular auth denies by default and reusable tenant/project checks pass; no production host is selected; no business behavior is exposed prematurely.

## Phase 2 — Persistence, storage and audit primitives

**Tasks/files:** run local PostgreSQL on Windows; add `db/schema/`, `db/migrations/`, `drizzle.config.ts`; model tenant/user/project, job/criteria/form versions, reusable tenant-scoped candidate identity, project-owned application, application-specific resume submissions/questionnaire answers/notes/profile snapshots, evidence, application-and-profile-version-linked evaluation runs/results, shortlist, interview stages, feedback, communications, possible identity-match suggestions, and domain audit. Add `server/services/audit-service.ts` and `server/integrations/storage.ts` with `FileStorageProvider` and a local filesystem adapter; keep a future S3-compatible adapter behind the interface. Candidate matching must suggest possible identity matches for manager review; it must not merge candidates automatically. Preserve historical applications and evaluation records.

**Tests:** migration tests on disposable PostgreSQL; constraints and tenant-isolation tests; one candidate with multiple applications; different resume submissions across applications; independent application-specific questionnaire answers, notes, and profile snapshots; evaluation runs linked to the correct application/profile version; historical applications/evaluations retained after new submissions or re-evaluation; possible duplicate suggestions do not merge identities; storage authorization tests; transactional audit tests proving domain mutation/audit consistency.

**Dependencies:** Phase 1; local PostgreSQL, Drizzle, driver and local filesystem storage adapter. Production database and object-storage providers are deferred.

**Acceptance:** versioned schema supports both intake modes; a tenant-scoped candidate identity can own multiple applications, each tied to one project; resume submissions, questionnaire answers, notes, and profile snapshots stay isolated per application; evaluations reference the correct application and profile version; historical applications and evaluations are preserved; duplicate detection only suggests possible matches and never auto-merges; tenant isolation and audit boundaries work; local files stay outside source control behind the storage interface; migrations are repeatable against local PostgreSQL.

## Phase 3 — Projects and public/private intake

**Tasks/files:** add `server/services/projects.ts`, `jobs.ts`, `forms.ts`, `intake.ts`; routes `server/routes/public-applications.ts` and `private-imports.ts`; manager project/form screens in `src/features/projects/`; public form in `src/features/apply/`; bulk upload in `src/features/candidates/`.

**Tests:** public/private contract parity through the same intake service; form validation; upload restrictions; duplicate submission/idempotency; authorization/audit; UI project creation/form/upload tests.

**Dependencies:** Phase 2.

**Acceptance:** both modes create project-scoped data and resume references via shared intake; neither starts evaluation; managers can inspect intake and processing state.

## Phase 4 — Resume processing, normalization, provenance

**Tasks/files:** implement `server/services/resume-processing.ts`, `candidate-normalization.ts`; integrate provider modules under `server/integrations/parser.ts`, `ocr.ts`, and scanner; add optional isolated worker only if Phase 0 warrants it; add profile correction UI under `src/features/candidates/` that creates a new profile version.

**Tests:** PDF/DOCX/scanned and malformed/oversized fixtures; adversarial prompt injection in resume, metadata and answers; assert no instruction/tool-policy changes; extraction schema validation; provenance/uncertainty; retry/idempotency; duplicate thresholds; public/private normalized-profile parity.

**Dependencies:** Phase 3; parser/OCR/scanning choice; optional queue decision.

**Acceptance:** one versioned profile pipeline serves both modes; claims link to source evidence; uncertainty is retained; injected text cannot control tools; possible duplicates are manager-resolvable.

## Phase 5 — Immutable evaluation and reviewer architecture

**Tasks/files:** implement deterministic experience/weighted scoring in `server/services/scoring.ts`; immutable snapshots/results in `server/services/evaluations.ts`; update existing `agent/instructions.md` for product policy; add reviewer subagents under `agent/subagents/skills-reviewer/`, `evidence-reviewer/`, `fairness-auditor/`; add narrow authorized operations in `agent/tools/`; reviewer procedures under `agent/skills/`; durable batch workflow under `agent/tools/` after checking Eve 1.10 workflow docs/API index; add evals under `evals/` and config.

**Tests:** scoring/rounding/missing-data/weights unit tests; append-only immutability tests; new-run linkage tests; workflow replay/retry/idempotency/cancel/partial-failure tests; reviewer output schemas and evidence validation; fairness and consistent-rubric fixtures; Eve evals; explicitly assert no status mutation, rejection, shortlist, or communication.

**Dependencies:** Phase 4; approved rubric/fairness policy; installed Eve workflow-world choice.

**Acceptance:** only a manager can start a run; outputs cite evidence and complete version provenance; scoring is deterministic; fairness/quality flags and uncertainty are exposed; reruns append; no automatic candidate action occurs.

## Phase 6 — Review and separate shortlist

**Tasks/files:** build result screens in `src/features/evaluations/`; separate shortlist page/actions in `src/features/shortlist/`; API route `server/routes/shortlist.ts`; authorized, transactional, audited manager decision service.

**Tests:** UI/API authorization and audit tests; stale result/version handling; assert agent/evaluator identities cannot mutate shortlist; read/view operations never change status.

**Dependencies:** Phase 5 result contract.

**Acceptance:** managers can inspect recommendation evidence, uncertainty and fairness flags; only explicit authorized manager action changes shortlist state; history is attributable.

## Phase 7 — Interview kits, stages, feedback and decisions

**Tasks/files:** add `server/services/interviews.ts`; stage configuration and screens in `src/features/interviews/`; generate evidence-aware interview kits for shortlisted candidates and on-demand question additions; add feedback/final decision flows; call brief and approved `tel:` handoff/provider integration.

**Tests:** stage config/transition permissions; interview question role relevance and evidence; feedback/final-decision audit; assert generation never changes status or contacts/calls candidates.

**Dependencies:** Phase 6; approved phone approach.

**Acceptance:** kits are generated only for shortlisted candidates; stages vary by project; additional questions are generated on demand; feedback and decisions are auditable; calls remain manager initiated.

## Phase 8 — Gmail OAuth and approved invitations

**Tasks/files:** add manager-scoped OAuth in `server/integrations/google-oauth.ts`; narrow invitation service/API in `server/services/communications.ts` and `server/routes/communications.ts`; invite preview, approval, result/recovery UI in `src/features/interviews/`; Eve tool/approval only if agent-triggered sending is actually required and documented in installed Eve docs.

**Tests:** OAuth scope/account binding, token redaction/refresh/revocation; require approval; deny wrong manager/project; idempotency and ambiguous failure handling; audit delivery result; assert no agent path can initiate/send without manager action and approval.

**Dependencies:** Phase 0 Google account/scopes; Phase 6/7 shortlist/interview; approved API package and credentials.

**Acceptance:** invitations send only after explicit manager action and approval; retries do not duplicate email; outcomes are audited; AI cannot contact candidates autonomously.

## Phase 9 — Hardening and release readiness

**Tasks/files:** complete `evals/`, application tests, redacted telemetry, audit/workflow retention controls, local migration/backup/recovery documentation, and final local verification. Only after the complete application passes local acceptance, decide whether to introduce production hosting/infrastructure, select a provider, configure production secrets/storage/database/workflow world, and add deployment configuration.

**Tests:** unit/domain, API auth, UI, Eve evals, workflow replay/idempotency, local PostgreSQL migration, security, fairness and adversarial prompt-injection suites; manual end-to-end runs on Windows for both intakes, including the same candidate identity applying to multiple projects via public application and private bulk upload, with application-specific resumes/answers/profile snapshots kept separate; explicit evaluation per application, manager shortlist, interview, approved invitation and final decision; verify earlier application/evaluation history remains intact; interrupt and restart the local Eve process to verify durable workflow recovery. If production deployment is later approved, add production-specific smoke, migration, backup and rollback verification after local acceptance.

**Dependencies:** Phases 1–8 and successful local end-to-end verification. Production host selection and production infrastructure are explicitly deferred to this final phase and are not prerequisites for building or verifying the SaaS locally.

**Acceptance:** the complete app passes its Windows local release checklist before any production decision; no AI path can reject/contact/call; evaluation snapshots remain immutable; defined actions have complete audit history; local durable workflows recover safely; recommendations expose evidence and uncertainty. Production hosting/infrastructure is considered only after this local acceptance and is a separate final-release decision.

## Dependency and compatibility plan (not installed)

Approve exact versions only when implementation is authorized: React 19, React DOM, Vite 8.3+, React Vite plugin, Tailwind; Drizzle ORM, PostgreSQL driver and Drizzle Kit; parser/OCR and malware scanner; Google OAuth/Gmail API; optional BullMQ + Redis client only for independent ingestion jobs; application test tooling. Existing dependencies are Eve 1.10.0, AI SDK `^7.0.172`, Zod 4.6.7, `@vercel/connect` 2.9.2, and TypeScript 7.0.2. Eve’s Vite docs specify Vite 8.3+ and its package lists React 19 as an optional peer. Drizzle documents `node-postgres`/`postgres.js`; current BullMQ docs specify Redis 6.2+ for the documented setup. Develop and verify on Node 26/npm on Windows. Production provider packages and host compatibility are considered only in Phase 9, after local acceptance. Do not modify package manifests before approval.

## Cross-phase gates

- **Fairness:** criteria job-related/versioned; protected attributes excluded from scoring; missingness, uncertainty and consistency checked.
- **Evidence:** every recommendation is tied to stored source provenance; unsupported assertions are rejected or flagged.
- **Human decisions:** evaluation start, shortlist, final decision, email and call are explicit, authorized and audited actions.
- **No automatic rejection/contact:** regression checks cover agent tools, workflow paths, API and UI.
- **Prompt injection:** candidate content cannot alter instructions/policies/tools or trigger side effects.
- **Immutable runs:** existing snapshots/results cannot be edited through normal APIs; correction creates a linked new run.
- **Durability:** jobs and side effects have one owner, idempotency, recovery behavior and observable state.
