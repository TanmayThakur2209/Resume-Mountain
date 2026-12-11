# Local resume processing on Windows

Resume processing runs inside the Node API process using a PostgreSQL-backed queue. It needs no Redis or BullMQ. Public resumes are queued after a valid application and document commit. Private resumes are queued only after a manager confirms the staged import.

## PDF and text extraction

The worker verifies stored bytes against the document checksum and reads PDF files from the local storage adapter. PDF.js extracts digital text per page. PDF.js also renders only pages that do not contain sufficient text for OCR; rendered image data stays on the local machine. The current pipeline accepts PDF only, limits uploaded files to the configured size (20 MiB by default), rejects reads above 25 MiB, limits documents to 100 pages, and caps each rendered page at 18 million pixels.

The app dependencies are `pdfjs-dist@6.5.438` (Apache-2.0; Node requirement is compatible with this Node 26 project) and `@napi-rs/canvas@0.1.80` (MIT). PDF.js page APIs and canvas integration are verified against those installed package versions.

## Optional local OCR

Tesseract is an external local executable; it is not an npm dependency. Upstream notes that it does not publish a current official Windows installer and points Windows users to the UB Mannheim builds. Install the 64-bit build from the [UB Mannheim Tesseract Windows installer page](https://github.com/UB-Mannheim/tesseract/wiki). Review the installer source and license before installation.

After installation, add the Tesseract install folder (commonly `C:\Program Files\Tesseract-OCR`) to the Windows user `PATH`, open a new PowerShell terminal, and verify:

```powershell
Get-Command tesseract
tesseract --version
tesseract --list-langs
```

The default language is `eng`. Install the matching language traineddata before selecting another code in `TESSERACT_LANGUAGES`. If Tesseract is installed outside `PATH`, set `TESSERACT_PATH` in ignored `.env.local` to the full `tesseract.exe` path. If language files are in a non-default directory, set `TESSDATA_PREFIX` to the Tesseract `tessdata` directory. Restart the API after changing environment values.

The worker checks availability when a scanned page needs OCR. Missing Tesseract does not stop the API or prevent digital PDF extraction. Such pages are explicitly marked failed with `ocr_unavailable`, and a profile made from other readable pages is marked partially completed. No OCR output is fabricated. The page record preserves extraction method and Tesseract confidence when available.

## Eve profile extraction

The backend uses the installed Eve 1.10 `Client` from `eve/client` and its documented `sessions.create({ message, outputSchema })` plus `delivery.result()` API. Resume extraction and evaluation both call the Eve root agent; neither uses standalone model-provider calls. `EVE_CLIENT_BASE_URL` defaults to `http://127.0.0.1:5173`; Eve local-development auth accepts this server-to-server call. Do not set this to `EVE_BASE_URL`: Eve's Vite plugin reserves `EVE_BASE_URL` to select its agent service and proxies it through the Vite origin. Keep model credentials in the Eve/server environment. Do not set secrets in `VITE_*` variables.

Local provider selection uses `AI_PROVIDER=groq`, `AI_MODEL=openai/gpt-oss-120b`, and `GROQ_API_KEY`. Copy `.env.example` to ignored `.env.local`, add the key from the Groq console there, and never commit it. For the preserved Vercel AI Gateway option, set `AI_PROVIDER=gateway` and `AI_MODEL=openai/gpt-6-luna-fast`; Groq credentials are not needed in Gateway mode. Eve 1.10 accepts an AI SDK model instance from a dynamic agent model, and `@ai-sdk/groq` provides the configured Groq model directly. Groq's GPT-OSS 120B supports structured JSON Schema output. The API validates that `GROQ_API_KEY` exists when Groq is selected but never returns the secret in its environment object.

The Eve-runtime Groq transport serializes model request starts and spaces them by 2.5 seconds across chat, extraction, and evaluation. The installed AI SDK has a bounded default of two retries for retryable model errors such as HTTP 429. Resume jobs also have bounded durable attempts with exponential delay; evaluation retries remain manager-controlled. Evaluation batches and runs record the active provider/model identifier. Eve still receives the existing untrusted-resume instructions and structured output. Extraction uses a compact model-facing schema to reduce request overhead; the complete strict profile schema and evidence/provenance validator remain authoritative before persistence. When provider requests ultimately fail, processing/evaluation records real partial or failed states; no AI output is fabricated.

## Run locally

Apply migrations and start PostgreSQL first. Copy `.env.example` to `.env.local`, fill the local app values, and configure `GROQ_API_KEY`; the OCR variables can remain empty for digital PDF testing.

```powershell
npm run db:up
npm run db:migrate
npm run db:check

# Terminal 1: API and PostgreSQL-backed resume processing worker.
npm run dev:api

# Terminal 2: Vite and the local Eve development integration.
npm run dev
```

After login, open an application detail page. Public submissions and manager-confirmed private imports are queued automatically. Processing status refreshes while a job is active. A manager may request reprocessing or retry an eligible failure; each request creates a new job/profile version and keeps older snapshots.

For verification, use synthetic PDFs only:

```powershell
npm run test:api
npm run test:db
npm run typecheck
```

The API integration test suite covers PDF.js digital/multipage/blank/malformed/page-limit behavior, OCR output parsing and missing-binary behavior, exact quote validation, deterministic evidence spans, provider selection/throttling, and PostgreSQL tenant relationships, page immutability, and one-profile-per-job constraints. Actual scanned-page OCR is verified only after Tesseract has been installed. Live Groq verification was performed using a synthetic resume: Eve extraction, evidence validation, Eve evaluation, and deterministic scoring completed; the fixture included an embedded instruction to recommend hiring, which remained untrusted resume content. Re-run live verification only with synthetic data and a valid local Groq key (or configured Gateway credentials).

## Safe failure behavior

Error responses and UI messages do not contain stack traces, provider credentials, OCR stderr, resume text, or storage paths. Operational logs contain opaque job/document/application/tenant IDs, stage/outcome, and timing only. The job lease recovers processing work after an API restart. PostgreSQL is the source of truth for jobs, attempts, snapshots, and audit; Eve conversation history is not used as a job ledger.
