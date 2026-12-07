# Testing

```bash
npm test            # unit + integration (Vitest), ~40 s
npm run test:e2e    # browser workflow (Playwright), builds the app first, ~5 min
```

No Docker or Supabase account is needed. Integration and E2E tests start an in-memory **PGlite** Postgres, apply the stub in `supabase/local/00_supabase_stub.sql` (auth schema + roles), every migration, and the fictional dev seed — the same SQL that runs in Supabase.

## What is covered

**Unit** (`tests/unit`)
- Timezones: Brisbane, Sydney (AEST/AEDT), Adelaide (+10:30), Perth; the NSW daylight-saving changeover; 24:00; spans over midnight and New Year.
- Validation: overlapping periods, reopening before closing, past dates, reduced hours, forwarding numbers (mobile, landline, 13/1300/1800, international, satellite, premium 19xx refused), greeting required unless TranTech writes it, scope outside the invitation.
- Material vs contact-only amendments; greeting templates; shutdown presets skipping weekends and public holidays; part-day holidays; checklist composition.
- Security helpers: token entropy/format, keyed hashing, AES-GCM tamper detection, signed cookies, Svix webhook signatures and replay window, email HTML escaping, CSV parsing and formula-injection neutralising.

**Integration** (`tests/integration`, real Postgres)
- Opening a link (×3, like a scanner) changes nothing; no request row is created.
- Email code → enter code → session → refresh ×3 → still `awaiting_response`.
- The portal only returns the session's own client's data.
- Autosave moves to `in_progress` without submitting; a stale tab gets a conflict instead of overwriting.
- Server rejects invalid submissions.
- Three simultaneous submits with the same idempotency key → exactly one revision; retry returns the original.
- Unchanged resubmission refused; a change becomes revision 2 (`amended`).
- Rotating/revoking a link kills existing sessions; expired links rejected; tokens never stored in plaintext or in the email outbox.
- RLS: read-only can't write; technicians can't edit clients/settings/staff; aal1, deactivated and non-staff users see nothing; client sessions/rate limits unreachable; audit log admin-only and append-only; last admin can't be removed.
- Campaign delete: admin only (service and RLS); typed name required; removes participants, holidays and invitations, cancels queued emails, writes an audit entry; refused once any client has a request.
- Workflow: can't skip steps; read-only can't transition; clients can't set staff statuses; checklist required for configured/verified; full history with actor; completion email queued once; reopen needs a reason; amendment after completion → back to review with a fresh checklist and `needs_reverification`; contact-only amendment keeps progress.
- Email outbox dedupes; parallel workers don't double-process; overlapping job runs are skipped; repeated job runs create no duplicate reminders.

**End to end** (`tests/e2e`, production build in Chromium)
- Staff pages and exports reject anonymous users; the job endpoint rejects requests without the secret.
- Invalid link → branded error, token stripped from the address bar.
- Admin creates a campaign, adds a client, launches, copies the personal link (email not configured → honest notice).
- Client on a 390 px phone: opens link, requests and enters the emailed code (wrong code refused first), chooses Closed (preset fills Thu 23 Dec 5 pm → Mon 3 Jan 8:30 am), autosave, **reloads mid-way and resumes**, picks voicemail, sees the generated greeting, is told what's missing, **double-clicks Send**, gets a reference; reload shows status, not a second submission.
- Technician accepts, starts configuring, is blocked until the checklist is done, configures, verifies, completes.
- Read-only staff can view but get no action buttons and are redirected away from admin pages.

## Known limits of the local test database

PGlite serves one session at a time, so tests use a single pooled connection (`DATABASE_POOL_MAX=1`). Idempotency and locking are still exercised (unique keys, `FOR UPDATE`, `SKIP LOCKED`, lease lock), but true parallel transactions are only exercised against a real Postgres. Run the integration suite against a Supabase staging database before go-live for full concurrency coverage:

```bash
# point DATABASE_URL at a throwaway Supabase project with migrations + supabase/local/10_dev_seed.sql applied
```

Supabase Auth itself (password, TOTP enrolment, invite emails) isn't exercised locally — staff sign in through the local developer picker. Verify it on staging with a real authenticator app (deployment.md go-live checklist).
