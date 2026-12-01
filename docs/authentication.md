# Authentication and permissions

## Staff

1. **Invite only.** An administrator invites from Settings → Staff (or `scripts/provision-admin.mjs` for the very first admin). Supabase emails a one-time link → `/auth/confirm` → `/staff/update-password`.
2. **Password** (min 12 chars) via Supabase Auth.
3. **MFA is mandatory.** After the password step the session is `aal1`; `/staff/mfa` enrols a TOTP authenticator (QR or setup key) or verifies an existing one, raising the session to `aal2`. RLS returns nothing to `aal1` sessions, so there is no way around this in the UI or API.
4. **Every request** verifies the JWT signature (`supabase.auth.getClaims()`), loads the `staff_profiles` row and checks `is_active`. The proxy refreshes sessions.
5. **Deactivation** sets `is_active = false` (RLS blocks immediately) and bans the Supabase user (no new sign-ins or refreshes).
6. **Sign out** clears the local session. Failed sign-ins, sign-ins, MFA verifications, password changes and sign-outs are audited.

### Roles

| | Administrator | Technician | Read-only |
|---|:-:|:-:|:-:|
| View everything operational | ✓ | ✓ | ✓ |
| Campaigns, invitations, requests, checklist, notes, holidays, templates | ✓ | ✓ | |
| Client directory (create/edit/import/archive) | ✓ | | |
| Settings, staff, email outbox, audit log, jobs | ✓ | | |

Enforced twice: in server actions (`assertStaff("operate" | "admin")`) and in Postgres RLS (`app.is_operator()`, `app.is_admin()`).

### Supabase project settings (required)

- Authentication → Sign In / Providers → **Allow new users to sign up: OFF**.
- Email provider on; **Confirm email** on. Minimum password length 12.
- Multi-Factor → **TOTP enabled**.
- URL configuration → Site URL = `APP_BASE_URL`; add `APP_BASE_URL/**` to redirect URLs.
- Email templates — change the links to the token-hash flow:
  - Invite user: `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=invite`
  - Reset password: `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery`
- Sessions: JWT expiry 3600 s; on Pro, set inactivity timeout (e.g. 12 h) and time-box (e.g. 7 days).
- SMTP: use Resend SMTP so invites come from TranTech's domain.

### Microsoft Entra ID later

Enable Supabase's Azure provider, add a "Sign in with Microsoft" button calling `signInWithOAuth({ provider: 'azure' })`, and keep `staff_profiles` as the allow-list (a Microsoft account without a profile sees nothing). Conditional Access can then supply MFA; until it's proven that Supabase reports `aal2` for those sessions, keep TOTP.

## Local developer sign-in

`LOCAL_DEV_AUTH=enabled` replaces Supabase Auth with a picker of seeded staff, signed with an HMAC cookie. It is ignored when `VERCEL`/`VERCEL_ENV` is set, in production builds, and when `DATABASE_URL` isn't localhost. Queries still run through the same RLS path with `aal2` claims.

## Clients

No accounts. See security.md: link (`/r#k=token`) → explicit Continue → `ttpp_portal` cookie (HttpOnly, Secure, SameSite=Strict, ≤ 30 days and never past the link's expiry). The session can read and write only that participant's request.
