# Environment variables

Validated at first use by `src/lib/env.ts`; a missing or malformed value fails loudly with the variable name.

| Name | Required | Scope | Notes |
|---|:-:|---|---|
| `DATABASE_URL` | yes | server | Postgres URL. Supabase transaction pooler in production (`prepare: false` is set). |
| `DATABASE_POOL_MAX` | no | server | Connections per server instance (default 5). |
| `APP_BASE_URL` | yes | server | Public origin, no trailing slash. Used in links, emails, CSRF origin checks. |
| `INVITATION_TOKEN_PEPPER` | yes | server | ≥ 32 chars. HMAC key for token and session lookups. Changing it invalidates all links and sessions. |
| `TOKEN_ENCRYPTION_KEY` | yes | server | 32 bytes base64. AES-256-GCM key for re-copyable invitation links. Changing it means links must be reissued. |
| `CRON_SECRET` | yes | server | ≥ 32 chars. Bearer token for `/api/jobs/tick`. |
| `DIRECTORY_ENCRYPTION_KEY` | optional | server | 32 bytes base64. Encrypts the Autotask directory at rest and opens uploaded exports. Unset = directory hidden. Changing it means re-importing. See [autotask-directory.md](autotask-directory.md). |
| `TURNSTILE_SITE_KEY` | prod | server | Cloudflare Turnstile site key for the invitation page's bot check. Public by nature, but served from the server so it needs no `NEXT_PUBLIC_` variable. |
| `TURNSTILE_SECRET_KEY` | prod | server | Turnstile secret key, used to verify each response. **If either Turnstile key is missing in production the client portal refuses to open** (fails closed). Local developer runs and tests skip the check. |
| `NEXT_PUBLIC_SUPABASE_URL` | prod | public | Supabase project URL. |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | prod | public | Publishable (anon) key. Safe to expose; RLS and the private schema protect data. |
| `SUPABASE_SECRET_KEY` | prod | server | Secret/service key. Only used to invite, ban and unban staff. |
| `RESEND_API_KEY` | optional | server | Without it, emails are recorded as "Not sent" and staff share links manually. |
| `RESEND_WEBHOOK_SECRET` | optional | server | `whsec_…`. Enables delivery/bounce tracking. |
| `STAFF_SSO_ALLOWED_DOMAINS` | optional | server | Comma-separated email domains allowed to use Microsoft 365 sign-in, e.g. `trantech.com.au`. Unset = hidden and refused. See [sso.md](sso.md). |
| `LOCAL_DEV_AUTH` | dev only | server | `enabled` → seeded-staff picker. Ignored on Vercel/production builds/non-local DBs. |

Generate the secrets with `npm run secrets`. Use different values for every environment.
