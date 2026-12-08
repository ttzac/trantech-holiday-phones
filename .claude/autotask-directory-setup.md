# Autotask directory: finishing the setup

State checked on 2 December 2026:

| Step | Status |
|---|---|
| `DIRECTORY_ENCRYPTION_KEY` in Vercel (Production) | **Done** (Secret, Production) |
| `DIRECTORY_ENCRYPTION_KEY` in `.env.local` | **Done** (a separate key) |
| Migration `20261202000100_autotask_directory` on production Supabase | **Done** via Supabase MCP. Both tables exist, with RLS on and 4 + 2 admin policies |
| typecheck, lint, unit/integration tests (104), build, e2e (7) | **All passed** |
| Directory code deployed | **Done.** Commit 70a9763 deployed to production with the Vercel CLI (trantech-phone-planner.vercel.app) |
| First real export and upload | Not done |

Part A has to be done in a terminal, by you or by Claude Code. A browser agent isn't allowed to type secrets into web pages, and these steps are quicker from the command line anyway. Part B is a prompt to paste into Claude in Chrome. It moves between your four tabs.

---

## Part A: terminal steps (do these first)

### A1. Create the encryption key

**Production (Vercel).** This generates a key and sends it straight to Vercel. It never appears on screen:

```powershell
node -e "process.stdout.write(require('crypto').randomBytes(32).toString('base64'))" | vercel.cmd env add DIRECTORY_ENCRYPTION_KEY production --sensitive
```

**Local (`.env.local`).** Use a separate key here, because keys must differ per environment:

```powershell
node -e "require('fs').appendFileSync('.env.local','\nDIRECTORY_ENCRYPTION_KEY='+require('crypto').randomBytes(32).toString('base64')+'\n')"
```

Restart `npm.cmd run dev` afterwards if it's running. Once a key is in use, don't change it: a new key makes the stored directory unreadable until you export and upload again.

### A2. Apply the migration to production

**Don't use `supabase db push` or `scripts/db/push.mjs` here.** The production migration history was recorded under different version numbers (`20261201230440…`) from the local file names (`20261201000100…`). Either tool would try to re-run `core_schema` from the start and fail.

Do one of these instead:

- **Easiest:** ask Claude Code to "apply the autotask directory migration to production with the Supabase MCP". It uses `apply_migration`, the same way the earlier migrations were applied.
- **By hand:** in Supabase, open **SQL Editor → New query**, paste the whole of `supabase/migrations/20261202000100_autotask_directory.sql` and click **Run**. This leaves no entry in the migration history.

To check it worked, run this in the SQL Editor:

```sql
select table_name from information_schema.tables
where table_schema = 'app' and table_name like 'directory_%';
```

You should get two rows back: `directory_companies` and `directory_imports`.

### A3. Deploy

Commit and push the directory work so Vercel builds it. Pushing also picks up the new environment variable. Run the checks first:

```powershell
npm.cmd run typecheck; if ($?) { npm.cmd run lint }; if ($?) { npm.cmd test }; if ($?) { npm.cmd run build }
```

Then commit and push, or ask Claude Code to do it. When the deployment is **Ready** in Vercel, Part B can start.

> If your "Autotask directory" tab is `localhost:3000`, you can do Part B against the local app before deploying. It will use `.env.local` and whatever database `.env.local` points at, so make sure A1 (local) and A2 were done for that database.

### A4. Autotask API user permissions

In Autotask, the API user's security level needs **read** access to **Companies** and **Contacts**. You can do this yourself, or let the browser agent do it in Part B (step 5). It will ask you before saving.

---

## Part B: prompt for Claude in Chrome

Copy everything inside the box into Claude in Chrome:

````text
You're finishing the setup of the Autotask directory in the TranTech Phone Planner. Four tabs are already open in this Chrome window. Start with tabs_context_mcp and match each tab by its title and URL:

  • "Autotask directory": the Phone Planner page /app/clients/directory (production domain or localhost:3000)
  • "Autotask export": the local export tool, http://127.0.0.1:<port>/…
  • "Users | Authentication": the Supabase dashboard, Authentication → Users
  • "Supabase SSO": not part of this task. Don't change anything there.

Ground rules:
  • Never type passwords, API secrets, integration codes or tokens. When a step needs one, stop and ask me to type it, then wait for me to say "done".
  • The directory key on the Phone Planner page starts with "ttdk1_". It's a PUBLIC key, so you may copy it and paste it into the export page.
  • Ask me before clicking anything that saves settings or changes permissions.
  • If a page shows an error, stop and tell me the exact error text. Don't try to work around it.

Steps:

1. Phone Planner tab ("Autotask directory"). Reload it.
   - If it says the directory isn't configured, or the page 404s, stop. It means the encryption key or the deploy isn't done yet (Part A). Tell me which one you saw.
   - If it shows a sign-in page, ask me to sign in.
   - If it says I'm not allowed, check step 4 first.
   - Otherwise, copy the full key that starts with "ttdk1_".

2. Export tab ("Autotask export").
   - If the page doesn't load, or says the link expired or the tool closed, ask me to double-click
     tools\autotask-export\Start Autotask Export.cmd again, then use the new tab it opens.
   - Paste the ttdk1_ key into the key field. If one is already there, replace it with the new key.
   - Leave Options at their defaults (active records, all company types) unless I say otherwise.
   - STOP. Ask me to type the Autotask API username, secret and integration code. Wait for "done".
   - Click "Export and encrypt". Watch the live counts until it finishes, then tell me the
     company and contact counts.
   - If it fails, give me the exact error. A field-name mismatch or a 401/403 error matters here: a 401/403 means
     the API user is missing Companies/Contacts read access (step 5).
   - The encrypted .ttdir file downloads. Accept the download.

3. Phone Planner tab again ("Autotask directory").
   - Use the upload control on the page to pick the .ttdir file you just downloaded. If you can't
     attach the file yourself, ask me to pick it from Downloads.
   - Submit the upload, then tell me the import result shown (companies added/updated/removed).
   - Go to Clients → Add client. Type the first few letters of a company you saw in Autotask and
     confirm it appears in the search. Don't create a client. Just report what the search shows.

4. Supabase tab ("Users | Authentication"). Only needed if step 1 or 3 said I'm not allowed.
   - The directory needs the "admin" staff role. Find my user in the list and tell me its
     user ID. Don't edit or delete any user. I'll check the role in the app.

5. Only if step 2 failed with a permissions error, and I've told you to: open Autotask in a new
   tab (I'll sign in). Go to Admin → Resources (Users) → find the API user → its Security Level.
   Show me the Companies and Contacts permission settings and ask before you change anything.

6. Back on the export tab, click "Close the tool". Then remind me to delete the .ttdir file from
   my Downloads folder.

When you're done, give me a short summary: the key was found (yes/no), the counts exported, the import result, whether the Add client search worked, and anything that failed.
````

---

## After it's done

- Delete the `.ttdir` file from Downloads. It's encrypted, but there's no reason to keep it.
- Run a new export and upload whenever Autotask changes enough to matter. Each upload replaces the directory, and companies that are already clients are kept.
- Tell Claude Code which steps are finished so it can update the rollout checklist.
