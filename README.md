# resume-mountain

This is an [eve](https://eve.dev) agent bootstrapped with [`eve init`](https://eve.dev/docs/reference/cli#eve-init).

## Getting started

Use Windows PowerShell, Node.js 26, and npm for local development. Copy `.env.example` to `.env.local`, fill in the local PostgreSQL, authentication, and storage values, and set `GROQ_API_KEY` if using the Groq provider. Keep the key in `.env.local`; do not place it in a `VITE_*` variable or commit it.

Start PostgreSQL and apply migrations:

```bash
npm run db:up
npm run db:migrate
npm run db:seed:local
```

Run the API and the Vite/Eve integrated frontend in separate PowerShell windows:

```powershell
npm run dev:api
```

```powershell
npm run dev
```

Open `http://127.0.0.1:5173` (use this exact address, not `localhost`: the API only accepts requests from the origin set in `APP_BASE_URL`). Local model settings are `AI_PROVIDER=groq` and `AI_MODEL=openai/gpt-oss-120b`. To use the preserved Gateway route, set `AI_PROVIDER=gateway` and `AI_MODEL=openai/gpt-6-luna-fast`. The API and Eve both read the server-side configuration; model credentials are never exposed to React.

For synthetic resume and evaluation verification, run `npm run test:api`, `npm run test:db`, `npm run typecheck`, `npm run build:web`, and `npm run build:agent`. See [local resume processing setup](docs/LOCAL_RESUME_PROCESSING.md) for provider, OCR, and recovery details.

Start by editing `agent/instructions.md` to define the agent's identity, purpose, tone, and response guidelines. Configure its model and runtime behavior in `agent/agent.ts`.

Add capabilities under `agent/`, including tools, connections, channels, skills, subagents, and schedules. eve reloads your changes as you work.

## Learn more

To learn more about eve, explore these resources:

- [eve documentation](https://eve.dev/docs) — learn about eve's features and authoring APIs.
- [eve on GitHub](https://github.com/vercel/eve) — view the source and contribute.

## Eve development

For an interactive local Eve session, run:

```bash
eve dev
```

Production hosting and deployment are deferred until local application verification is complete.
