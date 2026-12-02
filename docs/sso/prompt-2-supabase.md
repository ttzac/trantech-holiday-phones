# Prompt 2 — Finish SSO inside Supabase (browser agent)

Run this after Prompt 1 has finished. The values below are already filled in from the test-tenant run. Paste everything under the line into a second agent with browser use. Sign in to Supabase yourself first.

---

You are helping me finish Microsoft 365 single sign-on for an internal web app, **TranTech Phone Planner**. An earlier agent has already created the app registration in Microsoft Entra ID (our **test tenant**). You will configure the **Supabase project** in the browser and then test sign-in.

## VALUES
```
TENANT_ID=5f60b96a-e948-4f90-aa4a-19bdf9a98bc1
CLIENT_ID=75964def-df07-460b-ad6a-de48d62e1b48
AZURE_TENANT_URL=https://login.microsoftonline.com/5f60b96a-e948-4f90-aa4a-19bdf9a98bc1
FIRST_ADMIN_EMAIL=zac@trantech.com.au
FIRST_ADMIN_NAME=Zac Swalling
```
- Supabase project: `ypmrbckddfizylljjwwi` → https://supabase.com/dashboard/project/ypmrbckddfizylljjwwi
- App: https://trantech-phone-planner.vercel.app (sign-in page: `/staff/sign-in`)
- Entra redirect URI that is registered: `https://ypmrbckddfizylljjwwi.supabase.co/auth/v1/callback`

## Things you should know
- `FIRST_ADMIN_EMAIL` belongs to a **guest** account in the test tenant (its sign-in name looks like `zac_trantech.com.au#EXT#@tttrantechdemo.onmicrosoft.com`; its Email attribute is `zac@trantech.com.au`). Guest accounts sometimes behave differently with Supabase's Azure sign-in, so step 8 reports exactly what happens.
- A second assigned test user, David Tranter (`admin@tttrantechdemo.onmicrosoft.com`), exists on purpose as a person who is **not** staff.
- The app only lets email addresses on allowed company domains sign in, and only if an admin has added them as staff. I will tell you when the app's setting for that is switched on.

## Rules
- Work only in the Supabase dashboard for project `ypmrbckddfizylljjwwi`, and the app's sign-in page for the test. If the dashboard shows a different project name or reference, stop and tell me.
- If a sign-in, MFA prompt, consent screen or CAPTCHA appears, stop and ask me. Never type my passwords or codes.
- **Never type, paste, read out or store the Microsoft client secret.** At the secret field, stop and ask me to paste it myself, then continue once I confirm.
- Change only the settings listed below. Do not delete users, tables, keys, projects or other providers, and don't touch the database password or API keys.
- After each save, reload the page and confirm the setting stuck. Report what you changed as "was → now".
- If a screen looks different from these steps, describe it and ask me rather than guessing.

## Steps
1. **Enable the Azure provider.** Authentication → Sign In / Providers → **Azure**.
   - Enable it.
   - Client ID: `CLIENT_ID`.
   - Azure Tenant URL: `AZURE_TENANT_URL` exactly (no `/common`, no `/v2.0`, no trailing slash).
   - Leave "Allow users without an email" **off**.
   - **Client secret: stop here.** Tell me: "Please paste the Microsoft client secret into the Secret field yourself." Wait for me to say it's pasted. Then click Save.
   - Copy the **Callback URL (for OAuth)** shown on this panel and compare it with `https://ypmrbckddfizylljjwwi.supabase.co/auth/v1/callback`. They must match exactly. If not, stop and tell me.
2. **Turn off public sign-up.** Authentication → Sign In / Providers (or Settings → User Signups): turn **off** "Allow new users to sign up". Staff accounts are created by an administrator, and Microsoft sign-in links to them by email address. Leave the Email provider enabled and **Confirm email** on. Make sure automatic linking of identities with the same verified email is not disabled, if the dashboard shows that option.
3. **Enable MFA.** Authentication → Multi-Factor: make sure **TOTP** is enabled for enrolment and verification.
4. **URL configuration.** Authentication → URL Configuration.
   - Site URL: `https://trantech-phone-planner.vercel.app`
   - Redirect URLs: add exactly these (no wildcards), keeping any that already exist:
     - `https://trantech-phone-planner.vercel.app/auth/callback`
     - `https://trantech-phone-planner.vercel.app/auth/confirm`
     - `https://trantech-phone-planner.vercel.app/staff/update-password`
     - `http://localhost:3000/auth/callback`
5. **Email templates** (used only by the email-and-password fallback). Authentication → Email Templates:
   - **Invite user**: change the button link to `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=invite`
   - **Reset password**: change the link to `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery`
   Keep the rest of each template as it is.
6. **Sessions** (skip and tell me if the plan doesn't offer it). Authentication → Sessions: inactivity timeout 12 hours, time-box 7 days.
7. **Create the first administrator.**
   - Authentication → Users → Add user → **Create new user**: email `FIRST_ADMIN_EMAIL`, tick **Auto Confirm User**. The form requires a password: ask me to type a long random one myself and tell me it will never be used.
   - SQL Editor → run this single statement and show me the result:
     ```sql
     insert into app.staff_profiles (id, email, full_name, role)
     select id, lower(email), 'Zac Swalling', 'admin' from auth.users where lower(email) = lower('zac@trantech.com.au')
     on conflict (id) do nothing
     returning id, email, role;
     ```
     It must return exactly one row. If it returns none, stop and report.
   - Then **stop and tell me**: "Steps 1–7 are done. Please switch on Microsoft sign-in in the app (set `STAFF_SSO_ALLOWED_DOMAINS` in Vercel and redeploy) and tell me when it's live." Wait for me to say it is. Check by reloading `https://trantech-phone-planner.vercel.app/staff/sign-in` and looking for a **Sign in with Microsoft** button. If it isn't there, tell me and wait.
8. **Test sign-in.** Use a private browser window for each test and ask me to do any password or MFA entry.
   - **Test A — the administrator.** Click **Sign in with Microsoft** and sign in as `FIRST_ADMIN_EMAIL` (the guest account). Expected: Microsoft → back to the app → the **Set up two-step verification** page with a QR code. Stop there; I'll scan it myself.
     - If you land on the sign-in page with a message instead, copy the **exact message and the full address in the address bar** (error text only, no codes) and report it. Don't try workarounds.
     - Afterwards, in Supabase Authentication → Users, open the user and confirm an **azure** identity is now linked and report the email shown on it.
   - **Test B — a non-staff person.** Sign in with Microsoft as David Tranter (`admin@tttrantechdemo.onmicrosoft.com`). Expected: back at the sign-in page with "That account doesn't have staff access". Confirm he did **not** reach the staff pages.
   - **Test C — the app's own protection.** In a private window, open `https://trantech-phone-planner.vercel.app/app/requests` without signing in. Expected: redirected to the sign-in page.

## Report
Reply with a table: each step, what you changed (was → now), and pass/fail. List anything unexpected, any step you skipped and why, and the exact error text for any failure. Do not include any secret values.
