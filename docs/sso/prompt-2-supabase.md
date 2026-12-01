# Prompt 2 — Finish SSO inside Supabase (browser agent)

Run this after Prompt 1 has finished. Paste everything below the line into a second agent with browser use, **replacing the VALUES block with the hand-over block from Prompt 1**. Sign in to Supabase yourself first.

---

You are helping me finish Microsoft 365 single sign-on for an internal web app, **TranTech Phone Planner**. An earlier agent created the app registration in Microsoft Entra ID. You will configure the **Supabase project** in the browser and verify that sign-in works.

## VALUES (from the Entra agent)
```
TENANT_ID=
CLIENT_ID=
AZURE_TENANT_URL=https://login.microsoftonline.com/<TENANT_ID>
FIRST_ADMIN_EMAIL=
FIRST_ADMIN_NAME=
```
The Supabase project is `ypmrbckddfizylljjwwi`: https://supabase.com/dashboard/project/ypmrbckddfizylljjwwi
The app is https://trantech-phone-planner.vercel.app

## Rules
- Work only in the Supabase dashboard for project `ypmrbckddfizylljjwwi`, and the app's sign-in page for the final test. If the dashboard shows a different project name or reference, stop and tell me.
- If a sign-in, MFA prompt or CAPTCHA appears, stop and ask me. Never type my passwords or codes.
- **Never type, paste, read out or store the Microsoft client secret.** At the secret field, stop and ask me to paste it myself, then continue once I confirm.
- Change only the settings listed below. Do not delete users, tables, keys, projects or other providers, and don't touch the database password or API keys.
- After each save, reload the page and confirm the setting stuck. Report what you changed as "was → now".

## Steps
1. **Enable the Azure provider.** Authentication → Sign In / Providers → **Azure**.
   - Enable it.
   - Client ID: `CLIENT_ID`.
   - Azure Tenant URL: `AZURE_TENANT_URL` (format `https://login.microsoftonline.com/<tenant-id>`, no `/common`, no trailing slash).
   - Leave "Allow users without an email" **off**.
   - **Client secret: stop here.** Tell me: "Please paste the Microsoft client secret into the Secret field yourself." Wait for me to say it's pasted. Then click Save.
   - Copy the **Callback URL (for OAuth)** shown on this panel and compare it with `https://ypmrbckddfizylljjwwi.supabase.co/auth/v1/callback`. They must match exactly. If not, stop and tell me.
2. **Turn off public sign-up.** Authentication → Sign In / Providers (or Settings → User Signups): turn **off** "Allow new users to sign up". Staff accounts are created by an administrator, and Microsoft sign-in links to them by email address. Leave the Email provider enabled and **Confirm email** on.
3. **Enable MFA.** Authentication → Multi-Factor: make sure **TOTP** is enabled for enrolment and verification.
4. **URL configuration.** Authentication → URL Configuration.
   - Site URL: `https://trantech-phone-planner.vercel.app`
   - Redirect URLs: add exactly these (no wildcards), keeping any that exist:
     - `https://trantech-phone-planner.vercel.app/auth/callback`
     - `https://trantech-phone-planner.vercel.app/auth/confirm`
     - `https://trantech-phone-planner.vercel.app/staff/update-password`
     - `http://localhost:3000/auth/callback`
5. **Email templates** (only used for the email-and-password fallback). Authentication → Email Templates:
   - **Invite user**: change the button link to `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=invite`
   - **Reset password**: change the link to `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery`
   Keep the rest of each template as it is.
6. **Sessions** (skip and tell me if the plan doesn't offer it). Authentication → Sessions: set inactivity timeout to 12 hours and time-box to 7 days.
7. **Create the first administrator.**
   - Authentication → Users → Add user → **Create new user**: email `FIRST_ADMIN_EMAIL`, tick **Auto Confirm User**. A password is required by the form: ask me to type a long random one into it and tell me it will never be used.
   - SQL Editor → run this single statement (replace the two values), and show me the result:
     ```sql
     insert into app.staff_profiles (id, email, full_name, role)
     select id, lower(email), 'FIRST_ADMIN_NAME', 'admin' from auth.users where lower(email) = lower('FIRST_ADMIN_EMAIL')
     on conflict (id) do nothing
     returning id, email, role;
     ```
     It must return exactly one row. If it returns none, stop and report.
8. **Test the sign-in** (ask me first whether the app's `STAFF_SSO_ALLOWED_DOMAINS` setting includes this tenant's email domain; if not, stop, because the button won't appear). Open `https://trantech-phone-planner.vercel.app/staff/sign-in` in a **private window**.
   - Click **Sign in with Microsoft** and sign in as `FIRST_ADMIN_EMAIL` (ask me to do any password/MFA entry).
   - Expected: Microsoft sign-in → back to the app → "Set up two-step verification" (QR code). Stop there and let me scan it.
   - Also test the refusal: sign in with Microsoft as an assigned test user who has **no** staff record. Expected: the sign-in page shows "That account doesn't have staff access".

## Report
Reply with a table: each step, what you changed (was → now), and pass/fail. List anything unexpected, any step you skipped and why, and the exact error text for any failure.
