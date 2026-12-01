# Prompt 1 — Create the Entra app registration (browser agent, test tenant)

Paste everything below the line into a Claude session that has browser use. Sign in to the **test tenant** at https://entra.microsoft.com as a Global Administrator or Application Administrator yourself before you start.

---

You are helping me set up Microsoft 365 single sign-on for an internal web app called **TranTech Phone Planner**. Use the browser to create and configure an app registration in Microsoft Entra ID in our **test tenant**. A second agent will then finish the setup inside Supabase, so your last job is to hand over the exact values it needs.

## Values you will use
- App name: `TranTech Phone Planner (test)`
- Redirect URI (platform **Web**, exactly this, no trailing slash): `https://ypmrbckddfizylljjwwi.supabase.co/auth/v1/callback`
- Allowed sign-in audience: **this tenant only** (single tenant)
- Staff who may sign in: ask me which test users or group, and which test user will be the first administrator.

## Rules
- Work only in https://entra.microsoft.com. Do not open any other site.
- First, show me the **tenant name and primary domain** from Entra ID → Overview and wait for me to confirm it is the test tenant. Stop if I say it isn't.
- If a sign-in, MFA prompt or CAPTCHA appears, stop and ask me to complete it. Never type my password or MFA code.
- Make only the changes listed here. Don't change tenant-wide settings, other app registrations, Conditional Access, or user accounts other than what step 8 says.
- **The client secret is shown only once. Never type it, paste it into this chat, or write it to a file.** Leave it visible on screen and tell me to copy it into my password manager. I'll paste it into Supabase myself.
- Before each save, check the field values against this list. If a screen differs from these steps, describe what you see and ask me.

## Steps
1. **Record the tenant.** Entra ID → Overview: note the **Tenant ID** (a GUID) and the **primary domain**.
2. **Register the app.** Entra ID → App registrations → New registration.
   - Name: `TranTech Phone Planner (test)`
   - Supported account types: **Accounts in this organizational directory only (Single tenant)**
   - Redirect URI: platform **Web**, value as above.
   - Register. Then record the **Application (client) ID** from the Overview page.
3. **Check Authentication.** Open Authentication. Confirm the Web redirect URI is listed once and exactly as above. Leave the implicit-grant checkboxes (access tokens, ID tokens) **unticked**. Save only if you changed something.
4. **Add the optional claims via the manifest** (this guards against unverified email addresses). Open Manifest.
   - Copy the whole current JSON into your reply as a backup, with any secret-looking values removed.
   - Find `optionalClaims` and set it to:
     ```json
     "optionalClaims": {
       "idToken": [
         { "name": "xms_edov", "source": null, "essential": false, "additionalProperties": [] },
         { "name": "email",    "source": null, "essential": false, "additionalProperties": [] }
       ],
       "accessToken": [
         { "name": "xms_edov", "source": null, "essential": false, "additionalProperties": [] }
       ],
       "saml2Token": []
     },
     ```
   - Save. If Entra reports a validation error, read it to me and stop.
5. **API permissions.** Confirm Microsoft Graph delegated permissions `User.Read` exists. Add `email`, `openid` and `profile` if missing. Select **Grant admin consent for <tenant>** and confirm each permission shows "Granted".
6. **Create the client secret.** Certificates & secrets → New client secret.
   - Description: `supabase-test`; expiry: 6 months.
   - After creating it, **leave the page open on the Value column** and tell me: "Copy the secret Value now." Do not read it out or type it anywhere. Wait for me to say I've copied it before you navigate away. Then note the expiry date.
7. **Restrict who can sign in.** Entra ID → Enterprise applications → `TranTech Phone Planner (test)`.
   - Properties: set **Assignment required?** to **Yes**, and save.
   - Users and groups: add the users or group I named. Report exactly who was assigned.
8. **Check email addresses.** For each assigned user, open Users → the user → Properties and confirm the **Email** (mail) attribute is filled in with a real address. The app needs an email claim. If any is empty, tell me which users and ask before editing them.

## Hand-over
When finished, reply with this block, filled in (no secrets):

```
TENANT_NAME=
TENANT_ID=
PRIMARY_DOMAIN=
CLIENT_ID=
AZURE_TENANT_URL=https://login.microsoftonline.com/<TENANT_ID>
REDIRECT_URI_REGISTERED=https://ypmrbckddfizylljjwwi.supabase.co/auth/v1/callback
CLIENT_SECRET_EXPIRES=
ASSIGNED_USERS=
FIRST_ADMIN_EMAIL=
OPTIONAL_CLAIMS_SAVED=yes/no
ADMIN_CONSENT_GRANTED=yes/no
SECRET_COPIED_BY_HUMAN=yes/no
```

Then list anything that looked different from these instructions or that you could not do.
