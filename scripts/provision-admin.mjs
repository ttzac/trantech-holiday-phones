// Creates the FIRST administrator. Run once per environment, from a trusted machine:
//   node --env-file=.env.production.local scripts/provision-admin.mjs you@trantech.com.au "Your Name"
// Supabase emails an invitation. The person sets a password, then must enrol an authenticator app.
// Add --microsoft to create the account with no password and no email: the person then signs in with
// "Sign in with Microsoft" (requires STAFF_SSO_ALLOWED_DOMAINS and the Azure provider in Supabase).
// After this, administrators add everyone else from Settings → Staff.
import { createClient } from "@supabase/supabase-js";
import postgres from "postgres";

const flags = process.argv.slice(2).filter((a) => a.startsWith("--"));
const [email, ...nameParts] = process.argv.slice(2).filter((a) => !a.startsWith("--"));
const microsoft = flags.includes("--microsoft");
const fullName = nameParts.join(" ").trim();
if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || !fullName) {
  console.error('Usage: node --env-file=<env file> scripts/provision-admin.mjs <email> "<full name>"');
  process.exit(1);
}
for (const k of ["DATABASE_URL", "NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_SECRET_KEY", "APP_BASE_URL"]) {
  if (!process.env[k]) {
    console.error(`Missing ${k}`);
    process.exit(1);
  }
}

const local = /127.0.0.1|localhost/.test(process.env.DATABASE_URL);
const sql = postgres(process.env.DATABASE_URL, { prepare: false, max: 1, ssl: local ? false : "require" });
try {
  const [{ admins }] = await sql`select count(*)::int as admins from app.staff_profiles where role = 'admin' and is_active`;
  if (admins > 0 && !process.argv.includes("--force")) {
    console.error(`There is already an active administrator. Invite staff from Settings → Staff instead.`);
    process.exit(1);
  }
  const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SECRET_KEY, { auth: { persistSession: false } });
  const { data, error } = microsoft
    ? await supabase.auth.admin.createUser({ email: email.toLowerCase(), email_confirm: true })
    : await supabase.auth.admin.inviteUserByEmail(email.toLowerCase(), { redirectTo: `${process.env.APP_BASE_URL}/staff/update-password` });
  if (error) throw error;
  await sql`
    insert into app.staff_profiles (id, email, full_name, role) values (${data.user.id}, ${email.toLowerCase()}, ${fullName}, 'admin')
    on conflict (id) do update set role = 'admin', is_active = true, deactivated_at = null`;
  await sql`insert into app.audit_events (actor_type, action, entity_type, entity_id, summary)
            values ('system', 'staff.provisioned', 'staff', ${data.user.id}, ${`Initial administrator provisioned: ${fullName}`})`;
  console.log(microsoft ? `${email} can now use "Sign in with Microsoft". They enrol an authenticator app on first sign-in.` : `Invitation sent to ${email}. They must set a password and enrol an authenticator app before signing in.`);
} catch (e) {
  console.error("Failed:", e.message);
  process.exitCode = 1;
} finally {
  await sql.end();
}
