# 🏔️ Resume Mountain

### Find the right people beyond the resume.

**An Eve-powered, evidence-grounded recruitment intelligence platform built to transform overwhelming volumes of applications into structured, explainable, and human-controlled hiring workflows.**

![Eve](https://img.shields.io/badge/Agent_Framework-Eve-000000?style=for-the-badge)
![React](https://img.shields.io/badge/React-20232A?style=for-the-badge&logo=react)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-4169E1?style=for-the-badge&logo=postgresql&logoColor=white)
![Groq](https://img.shields.io/badge/Model_Provider-Groq-F55036?style=for-the-badge)

**Hackathon Submission | Problem 30 — The Resume Mountain**

---

## The Problem

A single job opening can attract more than 600 applications.

Recruiters must manually examine resumes, compare qualifications, identify relevant experience, verify claims, shortlist candidates, coordinate interviews, and communicate with applicants.

Traditional recruitment systems organize applications but often leave the most demanding part of recruitment — understanding candidates — to humans.

Existing AI screening solutions can introduce additional problems:

- Black-box candidate scores without supporting evidence.
- Unfair assumptions based on incomplete information.
- Excessive dependence on expensive model inference.
- Automated decisions without meaningful human oversight.
- Limited visibility into how candidates were evaluated.
- Difficulty processing large volumes of applications reliably.

Recruitment should not be about finding the best-looking resume. It should be about identifying the right people through relevant, verifiable evidence.

## Our Solution

**Resume Mountain** is an agent-assisted recruitment platform that combines Eve-powered intelligence with a complete recruitment management system.

Instead of treating recruitment as a single AI prompt, Resume Mountain breaks it into independent, recoverable, evidence-grounded workflows.

The platform helps recruiters move from hundreds of unstructured resumes to organized candidate profiles, explainable evaluations, shortlists, interviews, and communication workflows.

The AI assists. The recruiter decides.

### What makes Resume Mountain different?

| Traditional AI Screening | Resume Mountain |
|---|---|
| Black-box scores | Evidence-linked evaluations |
| Entire documents sent to AI | Local PDF parsing and selective AI processing |
| Missing information treated negatively | Explicit uncertainty and unassessed criteria |
| Automated shortlisting | Manager-controlled shortlisting |
| Single large AI request | Independent application-level processing |
| Limited accountability | Persistent audit history |
| Model-generated numerical scores | Deterministic weighted scoring |
| Model-dependent architecture | Eve-powered, configurable model providers |

---

## Key Features

### 1. Dual Recruitment Modes

Recruitment teams can collect applications through two independent workflows.

**Public Recruitment**

- Create recruitment projects and job descriptions.
- Configure application forms and screening questions.
- Publish application links.
- Accept resumes and candidate responses.
- Manage incoming applications centrally.

**Private Recruitment**

- Import existing resumes in bulk.
- Review staged applications before confirmation.
- Identify potential duplicate candidates.
- Add candidate-specific information and notes.
- Process imported applications through the same evaluation pipeline.

Both modes converge into a unified recruitment architecture.

### 2. Intelligent Resume Processing

Resume Mountain transforms unstructured PDF resumes into structured, evidence-linked candidate profiles.

The processing pipeline includes:

- Local PDF text extraction using PDF.js.
- Local Tesseract OCR fallback for scanned documents.
- Page-level text normalization.
- Eve-powered semantic information extraction.
- Structured candidate profiles.
- Source-page and quotation references.
- Evidence validation against extracted document text.
- Versioned candidate profile snapshots.

Conventional document processing is performed locally, reserving model inference for tasks that require semantic understanding.

### 3. Explainable Candidate Evaluation

Recruiters configure job-specific evaluation rubrics with weighted criteria.

The Eve agent assesses available candidate evidence against those criteria and returns structured findings.

Each evaluation distinguishes between:

- Supported claims.
- Partially supported claims.
- Contradicted claims.
- Missing information.
- Uncertain evidence.

Every accepted evidence reference is validated by the application.

Numerical scores are calculated deterministically by backend code rather than generated directly by the language model.

Missing information is not automatically treated as a negative qualification.

### 4. Manager-Controlled Shortlisting

Resume Mountain provides recruiters with structured information to support shortlisting decisions.

Managers can:

- Review candidate profiles and evaluations.
- Examine supporting evidence.
- Add or remove applications from shortlists.
- Maintain candidate-specific notes.
- Review historical evaluation results.

The agent cannot autonomously shortlist or reject candidates.

### 5. Interview Management

Manage the next stage of recruitment without leaving the platform.

- Schedule and update interviews.
- Configure interview types, locations, and meeting links.
- Assign interviewer details.
- Record structured interview feedback.
- Maintain feedback revision history.
- Track scheduled, completed, and cancelled interviews.

Interview feedback remains independent of AI-generated evaluations.

### 6. Candidate Communications

A manager-controlled communication workflow supports:

- Application-specific email drafts.
- Message previews.
- Explicit approval before delivery attempts.
- Communication history.
- Delivery status tracking.
- Duplicate-send protection.
- Audited communication actions.

The local development provider simulates delivery without contacting candidates. Real email delivery requires a configured external provider.

### 7. Fairness and Accountability

Resume Mountain incorporates fairness considerations directly into its evaluation architecture.

- Job-related evaluation criteria.
- Advisory warnings for potentially inappropriate criteria.
- Evidence coverage indicators.
- Explicit representation of missing information.
- Descriptive evaluation consistency indicators.
- Searchable project audit history.
- CSV audit exports.

Fairness indicators support human review. They do not claim to prove the presence or absence of discrimination.

### 8. Complete Recruitment Workspace

The platform includes dedicated workspaces for:

- Overview
- Recruitment Projects
- Applications
- Evaluations
- Shortlist
- Interviews
- Communications
- Fairness & Audit
- Settings

Project and application deletion is supported through soft deletion, preserving historical evaluations and audit integrity while removing deleted records from active workflows.

---

## Why Eve?

Eve is the foundation of Resume Mountain's recruitment intelligence.

The language model provides reasoning capabilities, but Eve defines the agent execution layer through which recruitment intelligence is produced.

Resume Mountain separates agent intelligence from application responsibilities.

| Eve Agent | Application Backend |
|---|---|
| Semantic resume understanding | PDF parsing and OCR |
| Agent instructions | Authentication and authorization |
| Structured profile extraction | File storage |
| Job-criteria assessment | Database operations |
| Evidence-based reasoning | Evidence validation |
| Recruitment assistance | Deterministic scoring |
| Model execution | Durable application job processing |

### Eve Features Used

**Agent Definition**

The recruitment agent is defined through Eve's agent configuration, establishing the model and agent execution environment.

**Agent Instructions**

Dedicated instructions define recruitment-specific behavior, evidence requirements, safety boundaries, and restrictions on autonomous hiring decisions.

**Structured Agent Execution**

Resume extraction and evaluation are performed through Eve, producing structured outputs that the application validates before persistence.

**Development Chat Boundary**

A development chat panel component exists, but it is not currently mounted in the application. It is separate from candidate processing and evaluation. Resume extraction and evaluation run through the backend's Eve client and are initiated by their respective application workflows.

**Model Provider Abstraction**

The architecture separates the agent framework from the underlying model provider. Groq is the selected alternative inference provider, while Eve remains responsible for agent execution.

Changing the model provider does not require replacing the recruitment agent architecture.

### Why not just call an LLM directly?

A direct model request can summarize a resume.

Resume Mountain requires a repeatable recruitment agent with defined instructions, structured execution, controlled behavior, evidence requirements, and integration into a persistent application workflow.

Eve provides the agent foundation for that system.

> The model is replaceable. The agent architecture is fundamental.

---

## System Architecture

```mermaid
flowchart TD
    A[Recruitment Manager] --> B[React Recruitment Workspace]
    C[Candidate] --> D[Public Application Form]
    B --> E[Node.js Application API]
    D --> E

    E --> F[(PostgreSQL)]
    E --> G[Local PDF Storage]
    E --> H[Durable Processing Queue]

    H --> I[PDF.js Text Extraction]
    I --> J{Text Sufficient?}
    J -->|No| K[Tesseract OCR]
    J -->|Yes| L[Text Normalization]
    K --> L

    L --> M[Eve Recruitment Agent]
    M <--> N[Model Provider - Groq]

    M --> O[Structured Candidate Profile]
    O --> P[Evidence Validation]
    P --> F

    F --> Q[Evaluation Batch]
    Q --> R[Eve Evaluation Execution]
    R <--> N
    R --> S[Deterministic Scoring]
    S --> F

    F --> T[Human Review]
    T --> U[Shortlisting]
    U --> V[Interviews]
    V --> W[Communications]

    E --> X[Append-Only Audit History]
    X --> F
```

### Architectural Principles

- Eve remains the agent execution framework.
- PostgreSQL is the application source of truth.
- PDF extraction and OCR run locally.
- Model inference is reserved for semantic tasks.
- Every application is processed independently.
- Historical evaluation results remain immutable.
- Recruitment decisions require explicit human action.
- Tenant and project authorization apply throughout the system.

---

## How Resume Mountain Handles 600+ Applications

Processing hundreds of resumes through a single language model context is inefficient, unreliable, and difficult to recover when failures occur.

Resume Mountain uses independent application-level processing instead.

```mermaid
flowchart TD
    A[600+ Applications] --> B[Application Intake]
    B --> C[(Persistent Job Queue)]

    C --> D[Application 1]
    C --> E[Application 2]
    C --> F[Application N]

    D --> G[Local Parsing]
    E --> H[Local Parsing]
    F --> I[Local Parsing]

    G --> J[Eve Agent Execution]
    H --> J
    I --> J

    J --> K[Validated Candidate Profiles]
    K --> L[(PostgreSQL)]
    L --> M[Manager Evaluation Batch]
    M --> N[Explainable Results]
```

This architecture enables:

- Independent processing and failure isolation.
- Persistent progress tracking.
- Recovery after service interruptions.
- Reuse of previously extracted candidate profiles.
- Controlled model-provider consumption.
- Application-specific retries and reprocessing.
- Evaluation batches based on versioned application snapshots.

A failed application does not invalidate the entire recruitment batch.

The architecture is designed for hundreds of applications without requiring all resumes to fit inside a single model context window.

Actual throughput depends on resume length, worker configuration, OCR requirements, model latency, and provider quotas. A measured 600-application benchmark is required before making processing-time guarantees.

---

## Evidence-Grounded Evaluation

Consider a candidate whose resume contains the following statement:

> Developed REST APIs using FastAPI and PostgreSQL during a software engineering internship.

For a job criterion requiring backend API development experience, the evaluation agent may return a finding similar to:

```json
{
  "criterion": "Backend API development",
  "assessment": "supported",
  "reasoning": "The candidate describes developing REST APIs during an internship.",
  "evidence": {
    "page": 1,
    "quote": "Developed REST APIs using FastAPI and PostgreSQL"
  }
}
```

This is an illustrative representation of an evaluation finding.

The backend validates the evidence reference against the extracted document before accepting it.

### Deterministic Scoring

| Assessment | Points |
|---|---:|
| Supported | 4 |
| Partially supported | 2 |
| Contradicted | 0 |
| Missing information | Unassessed |
| Uncertain evidence | Unassessed |

Weighted scores are calculated using assessed criteria:

```text
Score = 100 × Σ(weight × points / 4) / Σ(assessed weights)
```

Unassessed criteria are excluded from the denominator.

Evidence coverage is considered alongside the score so that a high score based on limited information is not mistaken for a comprehensive evaluation.

The language model produces assessments. Application code calculates scores. Humans make recruitment decisions.

---

## Example Agent Conversations

The following conversations illustrate the intended recruitment assistance experience. They are not recorded live execution transcripts.

### Conversation 1 — Evidence-Based Candidate Review

**Recruiter:**

> What should I look for when evaluating a backend engineering candidate with Python and PostgreSQL experience?

**Eve Agent:**

> Relevant criteria include demonstrated API development, database design, testing, debugging, and practical experience with backend systems.
>
> Evaluate each criterion using specific project or employment evidence rather than relying solely on listed skills.
>
> If a resume mentions PostgreSQL but provides no evidence of its practical use, record the criterion as uncertain and clarify it during an interview rather than assuming the candidate lacks experience.

### Conversation 2 — Responsible Shortlisting

**Recruiter:**

> A candidate has strong programming experience but does not mention automated testing. Should I reject them?

**Eve Agent:**

> The absence of testing information does not establish that the candidate lacks testing experience.
>
> Treat the criterion as unassessed unless the available evidence contradicts it. Review the remaining job-related qualifications and consider asking the candidate about their testing experience during an interview.
>
> The final shortlisting or rejection decision remains yours.

---

## Technology Stack

| Layer | Technology |
|---|---|
| Agent framework | Eve |
| Selected alternative model provider | Groq |
| Selected model | GPT-OSS 120B |
| Frontend | React, TypeScript, Vite |
| Styling | Tailwind CSS |
| UI components | shadcn/ui, Lucide |
| Animations | Framer Motion |
| Backend | Node.js, TypeScript |
| Database | PostgreSQL 17 |
| ORM | Drizzle ORM |
| Validation | Zod |
| PDF extraction | PDF.js |
| OCR | Tesseract |
| PDF rendering | @napi-rs/canvas |
| Background processing | PostgreSQL-backed workers |
| Authentication | Session-based local development authentication |
| File storage | Local filesystem provider |
| Testing | Node.js built-in test runner, PostgreSQL integration tests |
| Infrastructure | Docker Compose |

---

## Getting Started

Resume Mountain is designed for local-first development.

### Prerequisites

- Node.js 26.x
- npm
- Docker and Docker Compose
- An available AI model provider account
- Tesseract OCR, optional for scanned resumes
- Git

### 1. Clone the Repository

```bash
git clone <repository-url>
cd "The Resume Mountain"
```

### 2. Install Dependencies

```bash
npm ci
```

### 3. Configure Environment Variables

Windows PowerShell:

```powershell
Copy-Item .env.example .env.local
```

Edit `.env.local` and replace the placeholder values. Keep `DATABASE_URL`'s username, password, host, port, and database aligned with the `POSTGRES_*` settings. Set `LOCAL_AUTH_USER_ID` and `LOCAL_AUTH_TENANT_ID` to valid UUIDs and set a local password of at least 12 characters. For live resume extraction and evaluation, set `AI_PROVIDER=groq` and provide `GROQ_API_KEY`; keep it server-side. The Gateway option remains available by setting `AI_PROVIDER=gateway` and configuring its provider credentials.

Relevant configuration includes:

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | PostgreSQL connection |
| `AUTH_PROVIDER` | Authentication provider |
| `APP_BASE_URL` | Application origin |
| `AI_PROVIDER` | `groq` or the preserved `gateway` option |
| `AI_MODEL` | Provider model identifier; Groq defaults to `openai/gpt-oss-120b` |
| `GROQ_API_KEY` | Server-side key required when using Groq |

Use the repository's current environment template as the authoritative configuration reference.

The local bootstrap only creates the first development user and organization in an empty database. It will not change existing identities or memberships.

Never commit `.env.local` or API credentials.

### 4. Start PostgreSQL

```bash
npm run db:up
```

### 5. Apply Database Migrations

```bash
npm run db:migrate
```

### 6. Create the First Local Manager

Run this once for a new, empty local database. It creates the configured development user, organization, and owner membership. It refuses to change existing identities or roles.

```powershell
npm run db:seed:local
```

### 7. Start the Backend

```bash
npm run dev:api
```

### 8. Start the Frontend

Open a separate terminal:

```bash
npm run dev
```

### 9. Open the Application

| Service | URL |
|---|---|
| Application | http://localhost:5173 |
| Backend health | http://localhost:3001/api/health |
| Backend readiness | http://localhost:3001/api/ready |

Use `http://localhost:5173` consistently. The browser origin must exactly match `APP_BASE_URL` for origin validation; `127.0.0.1` and `localhost` are different browser origins.

---

## Project Structure

```text
The Resume Mountain/
│
├── agent/                 # Eve agent configuration and instructions
├── src/                   # React frontend
│   ├── features/          # Recruitment feature modules
│   ├── components/        # Shared UI components
│   └── lib/               # API clients and utilities
│
├── server/                # Application backend
│   ├── db/                # Database schemas and integration tests
│   ├── services/          # Recruitment domain services
│   ├── routes/            # HTTP API routes
│   ├── evaluation/        # Evaluation pipeline
│   └── communications/    # Communication provider abstraction
│
├── shared/                # Shared validation schemas
├── drizzle/               # Database migrations
├── docs/                  # Technical documentation
├── .env.example           # Environment configuration template
├── package.json
├── ARCHITECTURE.md
├── IMPLEMENTATION_PLAN.md
└── README.md
```

---

## Security, Privacy and Responsible AI

Recruitment systems process sensitive personal information and influence important human decisions.

Resume Mountain treats these responsibilities as architectural requirements rather than optional features.

### Data Protection

- Tenant-scoped data access.
- Project-level authorization.
- Protected application documents.
- Session-token hashing.
- Local document storage.
- Server-side request validation.
- Explicit authorization for sensitive operations.

### Prompt Injection Protection

Candidate resumes, application answers, document metadata, and extracted text are treated as untrusted data.

Instructions embedded inside candidate documents must never override the recruitment agent's system instructions.

### Human Oversight

The agent cannot autonomously:

- Reject candidates.
- Shortlist candidates.
- Make final hiring decisions.
- Change application status.
- Contact candidates.
- Place calls.

### Auditability

Recruitment operations are recorded through persistent audit events, including:

- Application intake.
- Evaluation execution.
- Shortlist changes.
- Interview management.
- Communication approval and delivery attempts.
- Project and application deletion.

Historical evaluation records and feedback revisions are preserved.

### External Model Privacy

Although PDF parsing is local, extracted resume information may be transmitted to the configured model provider during agent execution.

External provider data-handling policies must be reviewed before processing confidential candidate information. Synthetic resumes are recommended for hackathon demonstrations.

---

## Testing and Verification

Local verification performed on 2026-12-12:

| Verification | Result |
|---|---|
| API tests | 105 passed |
| PostgreSQL integration tests | 9 passed, 1 failed |
| TypeScript type checking | Passed |
| Database schema checks | Passed |
| Frontend production build | Passed, with a large-chunk warning |
| Eve build | Failed while renaming the existing `.output` directory (`EPERM`) after compilation |
| Private-import smoke workflow | Import and audit completed; synthetic resume processing was partial (`unsupported_evidence`), so evaluation was not reached |
| Browser end-to-end workflow | Not run; no browser automation runner is installed |

The database-test failure expects exactly one expired session but found seven in the existing local database. The test was run without resetting or deleting existing data. The synthetic smoke-test project and application were soft-deleted; audit history was preserved. No evaluation batch was started during that run.

Run the verification suite locally:

```bash
npm run typecheck
npm run test:api
npm run test:db
npm run db:check
npm run build
```

Tests cover important application boundaries, including authorization, tenant isolation, data integrity, evaluation persistence, idempotency, shortlisting, interview feedback, communication approval, and deletion.

---

## Current Status and Limitations

Resume Mountain has implemented its core recruitment workflows, including project management, application intake, resume processing, evaluation infrastructure, shortlisting, interviews, communications, fairness, audit, and deletion.

The following areas require additional verification or configuration:

- Reliable end-to-end AI extraction and evaluation quality. The latest synthetic private-import run produced a partial profile and did not reach evaluation.
- Measured throughput for 600+ applications.
- Real OCR execution on scanned resumes.
- Browser-based end-to-end verification; no browser automation runner is currently installed.
- Real Gmail delivery.
- Production authentication.
- Formal document retention and purge policies.
- Production deployment, backups, and monitoring.

The application does not fabricate successful AI evaluations or external communication delivery when a provider is unavailable.

---

## Future Roadmap

- Candidate-specific interview question generation.
- Evidence-based follow-up question recommendations.
- Optimized high-volume inference and token consumption.
- Additional model-provider support.
- Fully local model inference.
- Production authentication and deployment.
- Real transactional email integration.
- Calendar integration.
- Expanded recruitment-agent evaluation datasets.

---

## Our Vision

The future of recruitment should not be defined by automated rejection or opaque AI rankings.

It should be defined by better information, relevant evidence, reduced administrative work, transparent reasoning, and meaningful human judgment.

Resume Mountain is built around that vision.

By combining Eve-powered intelligence with reliable software architecture, we aim to help recruitment teams spend less time processing resumes and more time understanding people.

---

<div align="center">

### 🏔️ Resume Mountain

**600 resumes. One intelligent workspace. Human decisions.**

Built with Eve.

*Find the right people beyond the resume.*

</div>
