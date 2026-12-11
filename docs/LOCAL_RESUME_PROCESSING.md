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

The backend uses the installed Eve 1.10 `Client` from `eve/client` and its documented `sessions.create({ message, outputSchema })` plus `delivery.result()` API. The local `EVE_BASE_URL` defaults to `http://127.0.0.1:5173`; Eve's local development auth accepts this server-to-server call in local development. Keep model credentials in the Eve/server environment. Do not set secrets in `VITE_*` variables. When Eve/model credentials or the local Eve service are unavailable, extraction is reported as partial/failed and the profile retains only evidence-checked deterministic facts. The system does not return mock AI output. The local Eve smoke request reached the configured model route but received Vercel AI Gateway customer_verification_required because account billing verification is not enabled. Until that account is verified or server-side provider access is configured, actual structured model extraction remains unavailable and jobs correctly produce partial deterministic profiles. The selected Eve model was not changed.

## Run locally

Apply migrations and start PostgreSQL first. Configure the usual local app values in `.env.local`; the OCR variables can remain empty for digital PDF testing.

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

The API integration test suite covers PDF.js digital/multipage/blank/malformed/page-limit behavior, OCR output parsing and missing-binary behavior, exact quote validation, deterministic evidence spans, and PostgreSQL tenant relationships, page immutability, and one-profile-per-job constraints. Actual scanned-page OCR is verified only after Tesseract has been installed. Actual model output requires configured Eve model credentials.

## Safe failure behavior

Error responses and UI messages do not contain stack traces, provider credentials, OCR stderr, resume text, or storage paths. Operational logs contain opaque job/document/application/tenant IDs, stage/outcome, and timing only. The job lease recovers processing work after an API restart. PostgreSQL is the source of truth for jobs, attempts, snapshots, and audit; Eve conversation history is not used as a job ledger.
