# Database

All application tables are in the `app` schema. Migrations in `supabase/migrations/` are the only source of truth and are applied in filename order.

| Migration | Contents |
|---|---|
| `…0100_core_schema.sql` | Enums, all tables, indexes, constraints, `app.write_audit`, append-only audit trigger |
| `…0200_workflow_and_security.sql` | Status transition functions, `requests_guard` trigger, immutable revisions, checklist/invitation guards, RLS + grants, last-admin guard |
| `…0300_holidays_2026_2027.sql` | 231 verified public holidays from the Fair Work Ombudsman (generated, see docs/holidays.md) |
| `…0400_greeting_templates.sql` | Default greeting wording |
| `…0500_job_locks.sql` | Lease lock for the scheduled job |

## Tables

| Area | Tables |
|---|---|
| Staff | `staff_profiles` (1:1 with `auth.users`; role, active) |
| Settings | `settings` (single row) |
| Clients | `clients`, `client_contacts`, `client_locations`, `phone_systems`, `trading_hours`, `client_groups`, `client_group_members` |
| Calendar | `holidays` (jurisdiction, date, part-day start, region, substitute flag, source, verification) |
| Campaigns | `campaigns`, `campaign_holidays`, `campaign_participants` (scope: location/phone-system ids, empty = whole business) |
| Links | `invitations` (hash + ciphertext, status, passive/interaction tracking), `invitation_events`, `client_sessions` |
| Requests | `requests` (draft + two status tracks), `request_revisions` (immutable), `closure_periods`, `checklist_items`, `request_notes`, `status_history`, `follow_up_tasks` |
| Email | `email_outbox`, `email_events` |
| Ops | `job_runs`, `job_locks`, `rate_limits`, `audit_events` (append-only) |

Key constraints: one live invitation per participant (`invitations_one_live`), one request per participant, unique revision idempotency keys, unique email dedupe keys, `request_revisions` and `audit_events` can't be updated or deleted, revoked invitations can't be reactivated, there is always at least one active admin.

## Time

Instants are `timestamptz`. Business-local values are stored with their timezone: `closure_periods` keeps `starts_at/ends_at` (instants, computed with the client's IANA timezone) **and** `local_start_date/local_end_date` + `timezone`. Calendar dates (`holiday_date`, `period_start`) are plain `date`, and are returned to the app as `YYYY-MM-DD` strings.

## Status tracks

See AGENTS.md for the lifecycles. The functions `app.response_transition_allowed` and `app.implementation_transition_allowed` are the definitive rules; `app.requests_guard` enforces them and writes `status_history` with the actor (staff id from JWT, or `app.actor_type` for client/system) and an optional reason (`app.status_reason`).

## Adding a migration

1. Create `supabase/migrations/<yyyymmddhhmmss>_<what>.sql`.
2. New tables: `alter table … enable row level security;` + policies via `app.is_staff()/is_operator()/is_admin()`; grant to `authenticated` only what RLS should then filter.
3. `npm test` applies everything to a fresh database. `npm run db:local -- --reset` rebuilds your local DB.
4. Production: `supabase db push` (see deployment.md). Never edit a migration that has been applied anywhere.
