# Operations

## Daily

The Overview page lists what needs doing. The team also gets a 7 am summary email (Settings → General). Settings → Scheduled jobs warns if no scheduled run happened in the last day.

## Unsent request reminders

When a client chooses to leave Review and send, the portal queues one email per pending request revision. It becomes due five minutes later and is sent on the next job run if the request is still pending and reminders are enabled for the campaign. The production job runs on a 15-minute schedule. Vercel Hobby can delay a run within its 15-minute jitter window, so a reminder may arrive later than five minutes.

## Support tickets (Maxo reminders)

Phone Planner can email the support mailbox so every Maxo change becomes a helpdesk ticket. Turn it on in **Settings → Support tickets** (it is off after deploying). Tickets raised:

| Ticket | When | Subject starts |
|---|---|---|
| Set up | A client submits a request (optional switch) | `Phone Planner: set up holiday phones for …` |
| Changed | A client changes dates, call handling or greeting (contact-detail edits raise nothing). Lists earlier tickets that were sent and no longer apply. | `Phone Planner: CHANGED holiday phones for …` |
| Activate | *Activate lead* hours before closed or reduced hours start (default 24) | `Phone Planner: activate in Maxo by …` |
| Switch | Same lead, when a closure runs straight into reduced hours (or back) | `Phone Planner: switch schedule in Maxo at …` |
| Restore | *Restore lead* hours before phones return to normal (default 24) | `Phone Planner: restore normal phones by …` |

- Times are in the client's timezone. Each ticket carries the full setup brief, the current status, and a warning if the request isn't marked configured yet.
- Tickets go out whatever the request's status (except *No change required*, *Cancelled* or withdrawn), so a request configured weeks early still gets an on-the-day check.
- A request submitted inside the lead window gets its ticket on the next scheduled run. A change already due when tickets were turned on gets none — the request page says so.
- Each change is ticketed once. Changing dates gives the new times their own tickets; queued tickets for the old times are cancelled.
- The request page (**Setup → Support tickets**) shows every change, when its ticket will be raised, and whether it was sent.
- Tickets are sent from the *From address* in Settings → Email sender. Make sure your helpdesk accepts mail from that address and doesn't drop it as internal. Closing tickets in the helpdesk doesn't update Phone Planner: tick the checklist there.
- **When tickets go out is configurable** (Settings → Support tickets). *Closer to the closure* (default) holds the set-up ticket until the activate lead time (default 7 days) before the closure starts, so a client changing dates months ahead raises nothing; the ticket carries their latest details. If they change anything after a ticket has been sent, a CHANGED ticket follows. *Straight away* raises the set-up ticket on submission, as before. Lead times are in days, up to 90.

## Holiday heads-up emails (clients)

Settings → Holiday heads-up emails (off by default). Once an active campaign's period starts within the chosen number of days (default 42), each client who hasn't answered gets one "holidays are coming up, set your dates" email with their personal link. Sent once per invitation, weekdays 9 am to 5 pm in the client's timezone, skipped if the campaign's reminders are paused or the client was emailed in the last 3 days (it counts as a contact for reminder spacing). Clients who have already submitted are not emailed.


## Troubleshooting

| Symptom | Check |
|---|---|
| Client says the link doesn't work | Campaign page → their row: status Revoked/Expired? Use ⋯ → "Issue new link and email it". If email isn't configured, "Copy link" and send it yourself. |
| "This link is no longer active" | The link was rotated or revoked; a newer email exists. |
| Client can't see their dates/holidays | Client record → state, region and timezone. Public holidays → that state/year has data? |
| Emails not arriving | Settings → Email: status and last error. Resend dashboard for bounces. DNS (SPF/DKIM/DMARC). |
| Reminders not going out | Campaign status Active (not Paused)? Reply-by date passed? Reminders only go 9–5 on weekdays in the client's timezone and only after the first email was actually sent. |
| Technician can't mark configured/verified | Every checklist item must be Done or N/A; after a client amendment the checklist is fresh. |
| Staff member locked out | They need their authenticator. An admin can deactivate/reactivate; to reset MFA, remove the factor in Supabase → Authentication → Users → (user) → MFA factors. |
| No support tickets | Settings → Support tickets is on and has a mailbox? Settings → Email shows each `support ticket` email and its status. The request page lists what is scheduled. |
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
