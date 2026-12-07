# Deployment (Supabase + Vercel)

Two Supabase projects (or one production project + local PGlite for development) and one Vercel project. Preview deployments must never point at the production database.

## 1. Supabase

1. Create the production project in the **Sydney (ap-southeast-2)** region if you can (the current project is in Tokyo, ap-northeast-1). (Optionally a second "staging" project for Vercel Preview.)
2. Apply migrations:
   ```bash
   npx supabase login
   npx supabase link --project-ref <ref>
   npx supabase db push            # applies supabase/migrations only — never supabase/local
   ```
3. Confirm **Settings → API → Exposed schemas** does *not* include `app`.
4. Configure Auth exactly as in [authentication.md](authentication.md) (sign-ups off, TOTP on, templates, URLs, SMTP).
5. Note: Project URL, **publishable** key, **secret** key, and the **transaction pooler** connection string (port 6543).

## 2. Vercel

1. Import the Git repository (Framework: Next.js, root `/`). Functions are pinned in `vercel.json` to the region nearest the Supabase database (currently `hnd1`, Tokyo, to match ap-northeast-1).
2. Environment variables (Production; repeat with staging values for Preview):

   | Variable | Production value |
   |---|---|
   | `DATABASE_URL` | Supabase transaction pooler URL |
   | `APP_BASE_URL` | `https://phone.trantech.com.au` (or the vercel.app URL until DNS is ready) |
   | `INVITATION_TOKEN_PEPPER`, `TOKEN_ENCRYPTION_KEY`, `CRON_SECRET`, `DIRECTORY_ENCRYPTION_KEY` | `npm run secrets` — **different per environment**, mark as Sensitive |
   | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | from Supabase |
   | `SUPABASE_SECRET_KEY` | from Supabase (Sensitive) |
   | `TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY` | **required** — Cloudflare dashboard → Turnstile → add a widget for the app's hostname (Managed mode). Without them the invitation page refuses to open. |
   | `RESEND_API_KEY`, `RESEND_WEBHOOK_SECRET` | once the sending domain is verified. **Clients can't open their link without it**: the sign-in code is an email. |

   Never set `LOCAL_DEV_AUTH` on Vercel (it is ignored there anyway).
3. **Changing `TOKEN_ENCRYPTION_KEY` or `INVITATION_TOKEN_PEPPER` invalidates every live link.** Rotate only between campaigns, then use "Issue new link" for active clients.
4. Deploy. The schedule `phone-planner-tick` in `vercel.json` calls `/api/jobs/tick` every 15 minutes with `Authorization: Bearer $CRON_SECRET`. Check it under Project → Schedules, and in the app under Settings → Scheduled jobs. (Static schedules start active in Production and inactive in Preview.)
   - Follow-up: once a production build exists, switch the schedule to a private **function target** (`@vercel/schedules` `handleSchedule` + `experimentalTriggers`) using the function path shown by `vercel build`, then remove the CRON_SECRET check. Kept as a path target here because the App Router output path couldn't be verified without a linked project.
5. Domain: add `phone.trantech.com.au` in Vercel → Domains, create the CNAME it shows, wait for SSL. Update `APP_BASE_URL` and the Supabase Site URL.

## 3. Email (Resend)

1. Create a Resend account/team for TranTech and add the domain (e.g. `trantech.com.au` or a subdomain like `notify.trantech.com.au`).
2. Add the SPF, DKIM and (recommended) DMARC DNS records Resend shows. Wait for "Verified".
3. Set `RESEND_API_KEY`. In the app: Settings → General → sender address on the verified domain.
4. Resend → Webhooks → `https://<APP_BASE_URL>/api/webhooks/resend`, events: sent, delivered, bounced, complained, failed. Copy the signing secret to `RESEND_WEBHOOK_SECRET`.
5. Settings → Email shows status; retry anything that was recorded as "Not sent" while email was off.

## 4. Microsoft 365 sign-in (optional)

See [sso.md](sso.md) and the two browser-agent prompts in [docs/sso](sso/). Set `STAFF_SSO_ALLOWED_DOMAINS` in Vercel to switch the button on.

## 5. First administrator

```bash
vercel env pull .env.production.local --environment=production   # or create the file by hand
node --env-file=.env.production.local scripts/provision-admin.mjs zac@example.com "Full Name"
rm .env.production.local
```
They sign in with Microsoft and enrol an authenticator, then invite everyone else from Settings → Staff.

## 6. Go-live checklist

- [ ] `npm run typecheck && npm run lint && npm test && npm run build` green on the release commit
- [ ] Migrations applied; `app` schema not exposed; sign-ups disabled; TOTP on
- [ ] Admin provisioned and can sign in with MFA; a technician and read-only account tested
- [ ] Settings → company details, support phone, staff notification email
- [ ] Clients imported; spot-check contacts and timezones
- [ ] Test campaign against a TranTech-owned test client: invite email received, link works on a phone, submission appears, checklist → complete, completion email received, Settings → Scheduled jobs shows successful runs
- [ ] Archive the test client; delete the test campaign (admin, only if no client has responded) or archive it
- [ ] Supabase backups confirmed (see operations.md)

## Preview deployments

Preview must use a separate Supabase project (or none). Without Supabase env vars the staff sign-in page says it isn't configured; client links won't resolve because the database differs. Nothing a preview does can touch production data unless you give it production credentials — don't.
