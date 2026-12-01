# Operations

## Daily

The Overview page lists what needs doing. The team also gets a 7 am summary email (Settings → General). Settings → Scheduled jobs warns if no scheduled run happened in the last day.

## Troubleshooting

| Symptom | Check |
|---|---|
| Client says the link doesn't work | Campaign page → their row: status Revoked/Expired? Use ⋯ → "Issue new link and email it". If email isn't configured, "Copy link" and send it yourself. |
| "This link is no longer active" | The link was rotated or revoked; a newer email exists. |
| Client can't see their dates/holidays | Client record → state, region and timezone. Holiday calendar → that state/year has data? |
| Emails not arriving | Settings → Email: status and last error. Resend dashboard for bounces. DNS (SPF/DKIM/DMARC). |
| Reminders not going out | Campaign status Active (not Paused)? Reply-by date passed? Reminders only go 9–5 on weekdays in the client's timezone and only after the first email was actually sent. |
| Technician can't mark configured/verified | Every checklist item must be Done or N/A; after a client amendment the checklist is fresh. |
| Staff member locked out | They need their authenticator. An admin can deactivate/reactivate; to reset MFA, remove the factor in Supabase → Authentication → Users → (user) → MFA factors. |
| Jobs failing | Settings → Scheduled jobs shows per-step errors. Vercel → Project → Schedules shows execution history. |

Logs are structured JSON (`{"level":"error","scope":…}`) in Vercel's runtime logs; tokens are redacted and request bodies are never logged.

## Backups and recovery

- **Supabase** takes daily backups on all paid plans (7 days on Pro); Point-in-Time Recovery is an add-on. Enable PITR before the first Christmas campaign if the plan allows. On the Free plan there are no downloadable backups — use Pro for production.
- **Belt and braces:** a weekly `pg_dump` of the `app` schema to TranTech storage:
  ```bash
  pg_dump "$DATABASE_URL_DIRECT" --schema=app --no-owner --format=custom -f phone-planner-$(date +%F).dump
  ```
  (use the direct/session connection string, not the transaction pooler.)
- **Restore drill** (do once before go-live): restore a dump into a scratch Supabase project, point a Preview deployment at it, sign in and open a request.
- Exports (Requests → Export CSV) give a human-readable snapshot before each campaign closes.

## Data retention

Audit events older than `audit_retention_months` (default 84) are purged by the job. Client sessions are removed 30 days after expiry; rate-limit rows after a day; job history after 90 days. Requests and revisions are kept indefinitely so previous arrangements stay available; archive clients instead of deleting them.
