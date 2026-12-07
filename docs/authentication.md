# Authentication and permissions

## Staff

1. **Invite only.** An administrator invites from Settings → Staff (or `scripts/provision-admin.mjs` for the very first admin). The account is created with no password.
2. **Microsoft 365 only.** Staff sign in with "Sign in with Microsoft" (Supabase Azure provider). There is no email-and-password sign-in, password reset or invite-by-email in the app. If `STAFF_SSO_ALLOWED_DOMAINS` is unset, the sign-in page says sign-in isn't available.
3. **MFA is mandatory.** After the Microsoft step the session is `aal1`; `/staff/mfa` enrols a TOTP authenticator (QR or setup key) or verifies an existing one, raising the session to `aal2`. RLS returns nothing to `aal1` sessions, so there is no way around this in the UI or API.
4. **Every request** verifies the JWT signature (`supabase.auth.getClaims()`), loads the `staff_profiles` row and checks `is_active`. The proxy refreshes sessions.
5. **Deactivation** sets `is_active = false` (RLS blocks immediately) and bans the Supabase user (no new sign-ins or refreshes).
6. **Sign out** clears the local session. Refused Microsoft sign-ins, sign-ins, MFA verifications and sign-outs are audited.

### Roles

| | Administrator | Technician | Read-only |
|---|:-:|:-:|:-:|
| View everything operational | ✓ | ✓ | ✓ |
| Campaigns, invitations, requests, checklist, notes, holidays, templates | ✓ | ✓ | |
| Client directory (create/edit/import/archive) | ✓ | | |
| Delete a campaign no client has responded to | ✓ | | |
| Settings, staff, email outbox, audit log, jobs | ✓ | | |

Enforced twice: in server actions (`assertStaff("operate" | "admin")`) and in Postgres RLS (`app.is_operator()`, `app.is_admin()`).

### Supabase project settings (required)

- Authentication → Sign In / Providers → **Allow new users to sign up: OFF**.
- **Email provider: OFF** once Microsoft sign-in is confirmed working. The app never uses passwords, and leaving the provider on lets anyone with a password set call Supabase's API directly (they would still stop at the authenticator step, but there is no reason to allow it). Staff accounts are created by an administrator with no password.
- Multi-Factor → **TOTP enabled**.
- URL configuration → Site URL = `APP_BASE_URL`; add `APP_BASE_URL/auth/callback` to redirect URLs.
- Sessions: JWT expiry 3600 s; on Pro, set inactivity timeout (e.g. 12 h) and time-box (e.g. 7 days).

### Microsoft Entra ID

Implemented: see [sso.md](sso.md). Microsoft sign-in is the only first step; the authenticator-app step and all roles and database rules stay the same.

## Local developer sign-in

`LOCAL_DEV_AUTH=enabled` replaces Supabase Auth with a picker of seeded staff, signed with an HMAC cookie. It is ignored when `VERCEL`/`VERCEL_ENV` is set, in production builds, and when `DATABASE_URL` isn't localhost. Queries still run through the same RLS path with `aal2` claims.

## Clients

No accounts. See security.md: link (`/r#k=token`) → Turnstile check → 6-digit code emailed to the invitee → `ttpp_portal` cookie (HttpOnly, Secure, SameSite=Strict, ≤ 30 days and never past the link's expiry). The session can read and write only that participant's request.
