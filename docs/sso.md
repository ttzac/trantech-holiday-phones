# Microsoft 365 single sign-on

Staff can sign in with their Microsoft 365 work account. It uses Supabase's Azure provider, so the app never sees Microsoft credentials.

## How it works

1. **Sign in with Microsoft** (`/staff/sign-in`) → Supabase → Microsoft → back to `/auth/callback` (PKCE code flow).
2. `/auth/callback` accepts the person only if **both** are true: their email is in `STAFF_SSO_ALLOWED_DOMAINS`, and an administrator has already added them as staff (an active `staff_profiles` row). Anyone else is signed straight out and the attempt is audited (`auth.sso_refused`).
3. They continue to `/staff/mfa`. **Authenticator-app MFA is still required** after Microsoft sign-in: Supabase can't see whether Microsoft asked for MFA, and the database only returns data to `aal2` sessions. Entra Conditional Access still applies on top.
4. Everything after that is unchanged: roles, row-level security, audit log.

## Adding staff

Settings → Staff → **Add a staff member** → sign-in method **Microsoft 365**. This creates a confirmed Supabase account with no password and no email; their first Microsoft sign-in links to it by email address. This is why public sign-up stays **off** in Supabase. (`scripts/provision-admin.mjs --microsoft` does the same for the very first administrator.) Deactivating a person in Settings → Staff blocks them immediately, even though their Microsoft account still works.

## Turning it on

| Where | Setting |
|---|---|
| Vercel (production) | `STAFF_SSO_ALLOWED_DOMAINS=trantech.com.au` (comma-separate more, e.g. a test tenant's domain). Unset = button hidden and sign-in refused. |
| Entra | App registration, single tenant, redirect URI `https://<project-ref>.supabase.co/auth/v1/callback`, `xms_edov` + `email` optional claims, assignment required. |
| Supabase | Azure provider enabled with the tenant URL `https://login.microsoftonline.com/<tenant-id>`, sign-ups off, Site URL = `APP_BASE_URL`, redirect URLs including `<APP_BASE_URL>/auth/callback`. **Changing the app's domain only needs these Supabase URLs and `APP_BASE_URL` updated; the Entra redirect URI is Supabase's own callback and does not change.** |

Use the agent prompts to do the browser work: [Prompt 1 — Entra](sso/prompt-1-entra.md), then [Prompt 2 — Supabase](sso/prompt-2-supabase.md).

## Going from the test tenant to production

1. In the production Entra tenant, repeat Prompt 1 (a new app registration, **12–24 month** secret, calendar a reminder for rotation).
2. In Supabase, replace the Client ID, Secret and Tenant URL (Prompt 2, step 1).
3. Set `STAFF_SSO_ALLOWED_DOMAINS=trantech.com.au` only (remove the test domain).
4. Add each real staff member in Settings → Staff. Staff whose emails differ from their Microsoft sign-in name need the same address in both.

## Security notes

- The tenant URL pins sign-in to one directory; the allowed-domain check and the staff-profile requirement are independent second and third gates.
- The `xms_edov` claim lets Supabase know the email address is verified before linking to an existing account, which closes Microsoft's unverified-email impersonation issue for single-tenant apps.
- Rotate the Entra client secret before it expires; an expired secret shows "Microsoft sign-in didn't complete" and, because there is no password sign-in, **nobody can sign in until the secret is replaced** in Supabase. Put the expiry date in the calendar.
- There is no password break-glass route. If Microsoft sign-in is broken, recovery is: fix the Azure provider in the Supabase dashboard (replace the secret or tenant URL), or run `scripts/provision-admin.mjs --force` to re-create an administrator.
