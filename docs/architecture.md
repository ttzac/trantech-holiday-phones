# Architecture

```
 Client browser ──/r#k=token──▶ /r (static shell) ──POST /api/portal/preview──▶ passive lookup only
        │                                   └─POST /api/portal/verify/send (Turnstile) then /verify/confirm (emailed code) ──▶ HttpOnly session cookie
        └──/portal ──▶ server component (loadPortal) + client flow ──POST /api/portal/draft|submit
 Staff browser ──/staff/sign-in ─▶ Supabase Auth (password) ─▶ /staff/mfa (TOTP, aal2) ─▶ /app/*
        └── server components + server actions ──asStaff()──▶ Postgres as role "authenticated" (RLS)
 Vercel Schedules ──GET /api/jobs/tick (Bearer CRON_SECRET)──▶ runTick(): launches, reminders, expiry, outbox
 Resend ◀──fetch── processOutbox()      Resend ──webhook (Svix-signed)──▶ /api/webhooks/resend
```

## Decisions

- **One Next.js app, two experiences.** `/r` + `/portal` for clients, `/staff` + `/app` for staff. They share the design system and database layer, nothing else.
- **Direct Postgres (postgres.js), not the Supabase Data API.** All tables live in a private `app` schema that PostgREST doesn't expose, so the database has no public API surface at all. Staff queries run inside a transaction that does `set local role authenticated` with the verified JWT claims, so Supabase-style RLS still governs every staff read and write.
- **Supabase Auth for staff only.** Clients never get accounts. Staff identity = `auth.users.id` = `app.staff_profiles.id`, which keeps Microsoft Entra ID (Supabase's Azure provider) a configuration change later.
- **Client links are bearer capabilities, not identity.** A link is exchanged for a narrowly-scoped session on an explicit click. The session can only touch one campaign participant's request.
- **State machine in the database.** Triggers validate every status change, record who/when/why, and refuse completion without a verified checklist. Application code can't drift from the rules.
- **Transactional outbox for email.** Emails are rows written in the same transaction as the business change, deduplicated by key, claimed with `FOR UPDATE SKIP LOCKED`, sent with an idempotency key, retried with backoff. Links containing tokens are rendered at send time only.
- **Lease lock for jobs.** `app.job_locks` prevents overlapping runs even through Supabase's transaction pooler (where session advisory locks are unreliable).
- **No mock data path.** The same migrations run locally (embedded PGlite), in tests and in Supabase. Development seed data lives in `supabase/local/` which the Supabase CLI never reads.

## Request data model

A `request` belongs to one `campaign_participant` (campaign × client) and is created when the client first opens a session (after entering the emailed code). While the client edits, `requests.draft` holds their answers (optimistic `draft_version`). Each submission writes an immutable `request_revision` (full JSON payload + normalised `closure_periods` + its own `checklist_items`). `current_revision_id` points at the latest. Amendments never overwrite history.

## Where to look

| Concern | File |
|---|---|
| Who is signed in, permissions, RLS transaction | `src/lib/auth/staff.ts`, `src/lib/db.ts` |
| Client link → session → draft → submit | `src/lib/portal/service.ts` |
| Client form | `src/app/portal/flow.tsx` |
| Technician workspace | `src/app/app/requests/[id]/page.tsx`, `src/lib/staff/requests.ts` |
| Campaigns and invitations | `src/lib/staff/campaigns.ts` |
| Scheduled work | `src/lib/jobs/tick.ts` |
| Schema, RLS, triggers | `supabase/migrations/` |
