# TranTech Phone Planner

Holiday phone arrangements for TranTech Computers clients — Christmas shutdowns, Easter, public holidays, reduced hours and any other temporary closure.

- **Clients** get a personal, secure link (no account or password). In about a minute they say when they're closed, what callers should hear and where calls should go. Drafts save automatically.
- **TranTech staff** sign in with MFA, run holiday campaigns, track every client from invitation to completion, and work through a technician checklist while configuring Maxo by hand.
- **Nothing changes a phone system automatically.** Maxo is configured by a technician; the app records, checks and proves the work.

## Stack

Next.js 16 (App Router, TypeScript) on Vercel · Supabase Postgres + Supabase Auth · Tailwind CSS 4 · Zod · postgres.js · Resend (HTTP API) · Vitest · Playwright. No UI kit, no ORM, no state library.

## Quick start (local, no Docker, no Supabase account)

```bash
npm install
cp .env.example .env.local
npm run secrets            # paste the three values into .env.local
# in .env.local set: LOCAL_DEV_AUTH=enabled
npm run db:local           # terminal 1 — embedded Postgres with migrations + fictional seed data
npm run dev                # terminal 2 — http://localhost:3000/staff/sign-in
```

Local developer sign-in lets you pick a seeded staff member (admin, technician, read-only). It is refused on Vercel, in production builds and against any non-localhost database. See [docs/authentication.md](docs/authentication.md).

## Checks

```bash
npm run typecheck && npm run lint
npm test                   # unit + integration (real Postgres in-memory, RLS, state machine, idempotency)
npm run test:e2e           # full browser workflow (first run: npx playwright install chromium)
npm run build
```

## Documentation

| | |
|---|---|
| [AGENTS.md](AGENTS.md) | Rules for anyone (human or AI) changing this code |
| [docs/architecture.md](docs/architecture.md) | How the pieces fit together |
| [docs/database.md](docs/database.md) | Schema, migrations, status lifecycles |
| [docs/security.md](docs/security.md) | Threat model and controls |
| [docs/authentication.md](docs/authentication.md) | Staff auth, MFA, roles, client links |
| [docs/deployment.md](docs/deployment.md) | Supabase + Vercel setup, staff provisioning, go-live checklist |
| [docs/environment.md](docs/environment.md) | Every environment variable |
| [docs/testing.md](docs/testing.md) | What the tests prove and how to run them |
| [docs/design-system.md](docs/design-system.md) | Tokens, components, visual rules |
| [docs/holidays.md](docs/holidays.md) | Where holiday dates come from and how to add a year |
| [docs/integrations.md](docs/integrations.md) | How to add Maxo, Autotask, Entra ID later |
| [docs/operations.md](docs/operations.md) | Troubleshooting, backups and recovery |
