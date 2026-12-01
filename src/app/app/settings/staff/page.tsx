import type { Metadata } from "next";
import { revalidatePath } from "next/cache";
import { ActionForm } from "@/components/staff/action-form";
import { Field, Panel, Status } from "@/components/ui";
import { SubmitButton } from "@/components/ui/client";
import { asStaff, assertStaff, PermissionError, requireStaff } from "@/lib/auth/staff";
import { ssoEnabled } from "@/lib/auth/sso";
import { localDevAuthEnabled } from "@/lib/env";
import { logError } from "@/lib/http";
import { ROLE_LABEL } from "@/lib/labels";
import { inviteSchema, inviteStaff, updateStaffMember } from "@/lib/staff/team";
import { formatInstant } from "@/lib/time";

export const metadata: Metadata = { title: "Staff" };
type State = { ok?: boolean; error?: string; message?: string } | undefined;

async function inviteAction(_: State, form: FormData): Promise<State> {
  "use server";
  const p = inviteSchema.safeParse(Object.fromEntries(form));
  if (!p.success) return { error: p.error.issues[0].message };
  try {
    await inviteStaff(await assertStaff("admin"), p.data);
    revalidatePath("/app/settings/staff");
    return { ok: true, message: localDevAuthEnabled() ? "Added (local mode — no email sent)." : p.data.method === "microsoft" ? `${p.data.email} can now sign in with Microsoft.` : `Invitation emailed to ${p.data.email}.` };
  } catch (e) {
    if (e instanceof PermissionError || (e instanceof Error && !("code" in e))) return { error: (e as Error).message };
    logError("staff.invite", e);
    return { error: "Couldn't invite that person." };
  }
}

async function updateAction(_: State, form: FormData): Promise<State> {
  "use server";
  const id = String(form.get("id"));
  const op = String(form.get("op"));
  try {
    const staff = await assertStaff("admin");
    if (op === "role") await updateStaffMember(staff, id, { role: inviteSchema.shape.role.parse(form.get("role")) });
    else await updateStaffMember(staff, id, { active: op === "activate" });
    revalidatePath("/app/settings/staff");
    return { ok: true };
  } catch (e) {
    if (e instanceof Error && /administrator|not found|own/.test(e.message)) return { error: e.message.includes("at least one") ? "There must always be at least one active administrator." : e.message };
    logError("staff.update", e);
    return { error: "Couldn't update that staff member." };
  }
}

export default async function StaffPage() {
  const me = await requireStaff("admin");
  const sso = ssoEnabled();
  const team = await asStaff(me, (tx) => tx<{ id: string; email: string; fullName: string; role: string; isActive: boolean; lastSeenAt: Date | null }[]>`
    select id, email, full_name, role, is_active, last_seen_at from app.staff_profiles order by is_active desc, full_name`);
  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
      <Panel title="Team" flush>
        <ul className="divide-y divide-line">
          {team.map((t) => (
            <li key={t.id} className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0 text-[13px]">
                <p className="font-medium text-ink">
                  {t.fullName}
                  {t.id === me.id && <span className="font-normal text-muted"> (you)</span>}
                </p>
                <p className="text-muted">
                  {t.email} · {t.lastSeenAt ? `last active ${formatInstant(t.lastSeenAt, "Australia/Brisbane")}` : "not signed in yet"}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {!t.isActive && <Status tone="neutral">Deactivated</Status>}
                <ActionForm action={updateAction} className="flex items-center gap-2">
                  <input type="hidden" name="id" value={t.id} />
                  <input type="hidden" name="op" value="role" />
                  <label htmlFor={`role-${t.id}`} className="sr-only">
                    Role
                  </label>
                  <select id={`role-${t.id}`} name="role" defaultValue={t.role} className="control h-8 min-h-8 w-36 py-0 text-[13px]" disabled={!t.isActive}>
                    {Object.entries(ROLE_LABEL).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                  {t.isActive && (
                    <SubmitButton variant="secondary" size="sm">
                      Save
                    </SubmitButton>
                  )}
                </ActionForm>
                <ActionForm action={updateAction} confirm={t.isActive ? `Deactivate ${t.fullName}? They lose access immediately.` : undefined}>
                  <input type="hidden" name="id" value={t.id} />
                  <input type="hidden" name="op" value={t.isActive ? "deactivate" : "activate"} />
                  <SubmitButton variant={t.isActive ? "danger" : "secondary"} size="sm">
                    {t.isActive ? "Deactivate" : "Reactivate"}
                  </SubmitButton>
                </ActionForm>
              </div>
            </li>
          ))}
        </ul>
      </Panel>
      <Panel title="Add a staff member" description="Everyone must set up an authenticator app after their first sign-in.">
        <ActionForm action={inviteAction} className="space-y-3" resetOnSuccess>
          <Field label="Name" htmlFor="fullName">
            <input id="fullName" name="fullName" required className="control" />
          </Field>
          <Field label="Work email" htmlFor="email">
            <input id="email" name="email" type="email" required className="control" />
          </Field>
          {sso && (
            <Field label="Sign-in method" htmlFor="method" hint="Microsoft needs no email: add them here and they sign in with their work account.">
              <select id="method" name="method" defaultValue="microsoft" className="control">
                <option value="microsoft">Microsoft 365 (recommended)</option>
                <option value="email">Email and password</option>
              </select>
            </Field>
          )}
          <Field label="Role" htmlFor="role" hint="Technicians run campaigns and requests. Read-only can view everything but change nothing.">
            <select id="role" name="role" defaultValue="technician" className="control">
              {Object.entries(ROLE_LABEL).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </Field>
          <SubmitButton pendingLabel="Adding…">Add staff member</SubmitButton>
        </ActionForm>
      </Panel>
    </div>
  );
}
