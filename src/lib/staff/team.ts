import "server-only";
import { z } from "zod";
import { asStaff, audit, type Staff } from "../auth/staff";
import { supabaseAdmin } from "../auth/supabase";
import { sql } from "../db";
import { isAllowedSsoEmail, ssoEnabled } from "../auth/sso";
import { env, localDevAuthEnabled } from "../env";

export const inviteSchema = z.object({
  email: z.string().trim().toLowerCase().email("Enter a work email"),
  fullName: z.string().trim().min(2, "Enter their name").max(120),
  role: z.enum(["admin", "technician", "read_only"]),
  // microsoft: create the account with no password; they sign in with Microsoft 365. email: Supabase emails a password invite.
  method: z.enum(["microsoft", "email"]).default("email"),
});

/**
 * Invite-only staff onboarding. Supabase emails a one-time link; the person sets a password and
 * must enrol an authenticator before they can see anything. Public sign-up must stay disabled
 * in the Supabase project (see docs/authentication.md).
 */
export async function inviteStaff(staff: Staff, input: z.infer<typeof inviteSchema>) {
  let userId: string;
  if (localDevAuthEnabled()) {
    const [u] = await sql()<{ id: string }[]>`insert into auth.users (email) values (${input.email}) on conflict (email) do update set email = excluded.email returning id`;
    userId = u.id;
  } else if (input.method === "microsoft") {
    if (!ssoEnabled()) throw new Error("Microsoft sign-in isn't turned on yet.");
    if (!isAllowedSsoEmail(input.email)) throw new Error("That email isn't in a company domain allowed to use Microsoft sign-in.");
    // Pre-create a confirmed account so Supabase can keep public sign-up switched off. Their first
    // Microsoft sign-in links to it by email address.
    const { data, error } = await supabaseAdmin().auth.admin.createUser({ email: input.email, email_confirm: true });
    if (error || !data.user) throw new Error(/already|registered|exists/i.test(error?.message ?? "") ? "That email already has an account." : "Supabase couldn't create the account.");
    userId = data.user.id;
  } else {
    const { data, error } = await supabaseAdmin().auth.admin.inviteUserByEmail(input.email, { redirectTo: `${env().APP_BASE_URL}/staff/update-password` });
    if (error || !data.user) throw new Error(error?.message.includes("already") ? "That email already has an account." : "Supabase couldn't send the invitation.");
    userId = data.user.id;
  }
  await asStaff(staff, async (tx) => {
    await tx`insert into app.staff_profiles (id, email, full_name, role) values (${userId}, ${input.email}, ${input.fullName}, ${input.role})`;
    await audit(tx, "staff.invited", { type: "staff", id: userId }, `Added ${input.fullName} as ${input.role} (${input.method === "microsoft" ? "Microsoft sign-in" : "email invite"})`);
  });
}

export async function updateStaffMember(staff: Staff, id: string, patch: { role?: "admin" | "technician" | "read_only"; active?: boolean }) {
  if (id === staff.id && (patch.active === false || (patch.role && patch.role !== "admin"))) throw new Error("You can't remove your own administrator access.");
  await asStaff(staff, async (tx) => {
    const [p] = await tx<{ fullName: string }[]>`
      update app.staff_profiles set
        role = coalesce(${patch.role ?? null}::app.staff_role, role),
        is_active = coalesce(${patch.active ?? null}::boolean, is_active),
        deactivated_at = case when ${patch.active ?? null}::boolean = false then now() when ${patch.active ?? null}::boolean = true then null else deactivated_at end
      where id = ${id} returning full_name`;
    if (!p) throw new Error("Staff member not found.");
    await audit(tx, patch.active === false ? "staff.deactivated" : patch.active === true ? "staff.reactivated" : "staff.role_changed", { type: "staff", id }, `${p.fullName}: ${patch.active === false ? "deactivated" : patch.active ? "reactivated" : `role → ${patch.role}`}`);
  });
  // Deactivation takes effect immediately through RLS; banning also stops new sign-ins and token refreshes.
  if (patch.active !== undefined && !localDevAuthEnabled()) {
    await supabaseAdmin().auth.admin.updateUserById(id, { ban_duration: patch.active ? "none" : "876000h" });
  }
}
