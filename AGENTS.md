<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# TranTech Phone Planner — guide for coding agents

Read this whole file before changing anything. Then read the doc for the area you're touching in `docs/`.

## What the app does

Clients of TranTech Computers tell TranTech how their phones should behave over holidays and closures. Staff run **campaigns** (e.g. "Christmas and New Year 2026"), each client in a campaign gets a personal **invitation** link, the client fills in a **request** (dates → call handling → greeting → review), and technicians configure Maxo **by hand**, ticking a **checklist**, then verify and complete. The app never changes a phone system itself.

## Map

```
src/
  app/
    r/                     invitation landing (token in URL fragment → session)
    portal/                customer portal: overview.tsx hosts the single "Plan a closure" wizard (components/portal/plan), the calendar and requests, with the guidance layer (components/portal/guidance, docs/portal-guidance.md)
    staff/                 sign-in, MFA, password reset (+ actions.ts)
    auth/confirm/          Supabase invite/recovery email landing
    app/                   staff workspace (every page calls requireStaff)
      requests/ campaigns/ clients/ holidays/ templates/ activity/ settings/
    api/portal/*           client JSON endpoints (guardJsonPost: same-origin, JSON, rate limit)
    api/jobs/tick          scheduled job (CRON_SECRET)
    api/webhooks/resend    email delivery events (Svix signature)
    api/export/*           CSV exports (staff only, audited)
  lib/
    env.ts db.ts crypto.ts http.ts rate-limit.ts time.ts phone.ts greeting.ts labels.ts csv.ts
    auth/                  staff.ts (getStaffState, requireStaff, asStaff, audit), supabase.ts
    portal/                schema.ts (shared validation), service.ts (all client DB access), presets.ts
    staff/                 campaigns.ts requests.ts clients.ts team.ts directory.ts (all staff DB access)
    directory/             crypto.ts schema.ts: encrypted Autotask directory (docs/autotask-directory.md)
    requests/checklist.ts  configuration checklist per revision
    email/                 outbox.ts (enqueue), dispatch.ts (send), templates.ts, webhook.ts
    jobs/tick.ts           reminders, scheduled launches, expiry, summaries, cleanup
  components/ui            Vantu UI primitives (copied in, React Aria + Tailwind v4) — use these, don't invent new ones
  styles/                  Vantu tokens (theme.css), type utilities, globals.css
  utils/cx.ts              class-name merge helper
supabase/migrations        the only way to change the database
supabase/local             LOCAL ONLY: Supabase stub + fictional seed
tests/unit tests/integration tests/e2e
archive/                   retired code, reference only: never import it (see archive/legacy-holiday-workflow-v1/README.md)
```

## Rules that must never be broken

1. **Every staff page, action and route starts with `requireStaff()` / `assertStaff(permission)`.** Every staff database call goes through `asStaff(staff, tx => …)` so it runs as the Postgres `authenticated` role under RLS. Never query staff data with the plain `sql()` pool.
2. **Client portal code is the only code that uses `withSystemTx` for client data, and every query in it must be scoped to the session's `participantId`/`clientId`/`invitationId`.** Never accept a client id, request id or invitation id from the browser.
3. **Never store, log or email a plaintext invitation token.** Tokens are stored as `token_hash` (HMAC) + `token_ciphertext` (AES-GCM). Links are built at send/copy time (`invitationLink`). Links use the URL fragment (`/r#k=…`) so tokens never reach server logs or Referer headers.
4. **Opening, refreshing or closing any page must not change a request's status.** Only `startSession` (explicit Continue click), `saveDraft` (→ in_progress) and `submitRequest` (→ submitted/amended) change client-side state. GET handlers must stay side-effect free (except passive-access counters).
5. **Status changes are enforced in the database.** `app.requests_guard` checks every transition, records history and blocks completion without a verified checklist. Don't bypass it, don't "fix" a failing transition by updating the table directly, don't weaken `implementation_transition_allowed`. If you add a status, update the enum, the guard functions, `labels.ts` and the tests together.
6. **Never pretend.** Don't show "sent" unless the provider accepted it, "delivered" unless a verified webhook said so, "configured" unless a technician marked it. No placeholder data, dead buttons or fake numbers in production code.
7. **Do not expose the `app` schema through the Supabase Data API**, do not add RLS policies for `anon`, and do not grant anything on `client_sessions`, `rate_limits` or `job_locks` to `authenticated`.
8. **Secrets stay server-side.** Only `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` may be public. Files that touch the DB, secrets or tokens import `"server-only"`.
9. **Never hardcode** years, holiday dates, Christmas dates, timezones (use the client's), company details (use `app.settings`), domains (use `APP_BASE_URL`) or staff emails.
10. **Never invent public holiday dates.** Add them from an official source (see `docs/holidays.md`).

## Status lifecycles (keep in sync with the DB)

- Invitation: `not_sent → queued → sent | delivery_failed`, any → `expired` (job) or `revoked` (staff; permanent).
- Client response: `awaiting_response → in_progress → submitted → (amendment_requested →) amended`, `withdrawn`.
- Implementation: `not_started → awaiting_review → (awaiting_clarification) → ready_to_configure → assigned → configuration_in_progress → configured → verified → completed`. Also `no_change_required` (client open as normal), `cancelled`. A client submission always moves it to `awaiting_review`; a material amendment after configuration sets `needs_reverification` and creates a fresh checklist.

## Making changes

- **Database:** add a new file `supabase/migrations/<UTC timestamp>_<name>.sql`. Never edit an applied migration. Enable RLS on new tables and add policies using `app.is_staff()/is_operator()/is_admin()`. Run `npm test` — it applies every migration to a fresh Postgres.
- **New staff feature:** service function in `src/lib/staff/*.ts` (uses `asStaff`, writes `audit(...)`), server action next to the page that calls `assertStaff(...)` and returns `{ error }` instead of throwing, page uses `requireStaff(...)`.
- **UI:** built on Vantu UI. Use `components/ui` (`Panel`, `PageHeader`, `Input`/`Textarea`/`Select`/`DatePicker` with `label`, `Button`/`ButtonLink`/`LinkButton`, `Alert`, `StatusBadge`, `EmptyState`, …) and semantic tokens from `src/styles/theme.css` — never raw hex or Tailwind palette colours (the default palette is reset). Read `docs/design-system.md` first. New primitives are copied from https://vantu-ui.vercel.app, not invented.
- **Dependencies:** don't add one if a few lines of code will do. Justify any addition in the PR.
- **Performance:** server components by default; `"use client"` only for interactive pieces. No client-side data fetching libraries. Paginate lists. Index new query patterns.
- **Backward compatibility:** request revisions are immutable JSON (`schema_version`). If you change `draftSchema`, keep old payloads parseable (add fields with defaults; never rename or remove) or bump `schema_version` with a migration path.

## Verify before you say it works

```bash
npm run typecheck && npm run lint && npm test && npm run build
npm run test:e2e   # for anything touching the client flow or staff workflow
```
Report exactly what you ran and what passed. If something couldn't be verified, say so.
