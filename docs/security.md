# Security model

The app holds client contact details, business schedules and call-routing instructions. Call forwarding can be abused for toll fraud or to intercept a business's calls, so changes are always reviewed and applied by a TranTech technician.

## Threats and controls

| Threat | Control | Where |
|---|---|---|
| Someone guesses or enumerates invitation links | 256-bit random tokens; format check before lookup; HMAC lookup; Postgres-backed rate limits per fingerprint (30 previews / 15 session starts per 5 min) | `crypto.ts`, `http.ts`, `api/portal/*` |
| Tokens leak through logs, analytics, Referer | Token lives in the URL fragment (never sent to servers); stripped from the address bar on load; `Referrer-Policy: no-referrer`; no third-party scripts; tokens never stored in plaintext, never in the outbox, never in audit; error logs redact 43-char tokens | `r/landing.tsx`, `next.config.ts`, `email/dispatch.ts`, `http.ts` |
| Email security scanners/prefetchers "use" a link | Opening a link only records passive access. A session starts only on an explicit POST from a Continue click. Drafts and submissions need that session. | `portal/service.ts` |
| A client sees another client's data | Session is bound to one invitation → participant. Every portal query is scoped to it; IDs are never taken from the browser. Tested. | `portal/service.ts`, `tests/integration/lifecycle.test.ts` |
| Revoked/expired links keep working | Every session check joins the invitation, campaign and client status; revoke/rotate/expire/archive end sessions instantly | `resolveSession` |
| Staff without MFA, deactivated staff, or non-staff Supabase users read data | RLS requires an active `staff_profiles` row **and** `aal = 'aal2'` in the verified JWT. Deactivation also bans the Supabase user. | migrations 0100/0200, `team.ts` |
| Privilege escalation between roles | Role checks in actions (`assertStaff`) **and** RLS (admin-only client directory, settings, staff; read-only role has no write policies) | `auth/staff.ts`, migration 0200 |
| Direct database access through Supabase APIs | `app` schema is not exposed via the Data API; `anon` has no grants; client sessions/rate limits/job locks are not granted to `authenticated` | migration 0100/0200 |
| Skipping workflow steps / fake completion | DB trigger validates transitions, checklist completion, re-verification after amendment, reason for reopening | `app.requests_guard` |
| Audit tampering | `audit_events` rejects UPDATE/DELETE (except retention purge by the job), inserts only through `app.write_audit` for staff | migration 0100 |
| Toll fraud via forwarding | Premium 19xx numbers refused; international, satellite and 05 numbers flagged; every forwarding request gets a mandatory "confirmed with client on a known number" checklist item and a prominent warning | `phone.ts`, `checklist.ts`, request page |
| CSRF | Server actions (Next.js origin check); portal APIs require same-origin `Origin` + JSON; portal cookie `SameSite=Strict`; staff cookies `SameSite=Lax` + HttpOnly | `http.ts` |
| XSS | React escaping; greetings are plain text; email templates escape every value; strict CSP with per-request nonce and `strict-dynamic`, no third-party origins | `proxy.ts`, `email/templates.ts` |
| SQL injection | Tagged-template parameterised queries only (`postgres`); the few `unsafe` calls use constants | `db.ts` |
| Spreadsheet formula injection in exports | Cells starting with `= + - @` are prefixed | `csv.ts` |
| Private pages cached or indexed | `Cache-Control: private, no-store`, `X-Robots-Tag: noindex`, robots meta, `robots.txt` disallow all | `proxy.ts`, `layout.tsx` |
| Webhook spoofing | Svix HMAC signature + 5-minute replay window; idempotent on event id | `api/webhooks/resend`, `email/webhook.ts` |
| Scheduled endpoint abuse | Constant-time `CRON_SECRET` check; lease lock; idempotent steps | `api/jobs/tick` |
| Secrets exposure | Only the Supabase URL and publishable key are public; everything else is read in server-only modules | `env.ts` |

## A link is not an identity

An invitation link proves possession of the email, not who is using it. That is why requests are reviewed, forwarding is confirmed by phone on a number already on file, and nothing is applied automatically.

## Headers

HSTS (2 years, preload), `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY` + `frame-ancestors 'none'`, `Referrer-Policy: no-referrer`, `Permissions-Policy` (camera, mic, geolocation, payment off), COOP/CORP same-origin, CSP with nonce. `style-src` allows inline styles (used for progress bar widths); scripts are nonce-only.

## Not yet implemented (deliberately)

- **Audio uploads** for greetings are not built (no fake toggle). When added: private Supabase Storage bucket, signed URLs, type/size checks, malware scanning.
- **Vercel Firewall / BotID** rules are not configured in code. Consider a rate-limit rule on `/api/portal/*` at the edge as an extra layer.
