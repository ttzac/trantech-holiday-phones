import { KeyRound, Mail, ShieldCheck, User } from "lucide-react";
import { zodFail } from "@/lib/forms";
import type { Metadata } from "next";
import { revalidatePath } from "next/cache";
import { ActionForm } from "@/components/staff/action-form";
import { Input } from "@/components/ui/input";
import { Panel } from "@/components/ui/panel";
import { Select } from "@/components/ui/select";
import { StatusBadge } from "@/components/ui/status-badge";
import { SubmitButton } from "@/components/ui/submit-button";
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
  if (!p.success) return zodFail(p.error);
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
        <ul className="divide-y divide-line-subtle">
          {team.map((t) => (
            <li key={t.id} className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0 text-base">
                <p className="font-medium text-fg">
                  {t.fullName}
                  {t.id === me.id && <span className="font-normal text-fg-muted"> (you)</span>}
                </p>
                <p className="text-fg-secondary">
                  {t.email} · {t.lastSeenAt ? `last active ${formatInstant(t.lastSeenAt, "Australia/Brisbane")}` : "not signed in yet"}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {!t.isActive && <StatusBadge tone="neutral">Deactivated</StatusBadge>}
                <ActionForm action={updateAction} className="flex items-center gap-2">
                  <input type="hidden" name="id" value={t.id} />
                  <input type="hidden" name="op" value="role" />
                  <Select aria-label="Role" name="role" size="sm" className="w-40" defaultValue={t.role} isDisabled={!t.isActive} options={Object.entries(ROLE_LABEL).map(([value, label]) => ({ value, label }))} />
                  {t.isActive && (
                    <SubmitButton variant="secondary" size="xs">
                      Save
                    </SubmitButton>
                  )}
                </ActionForm>
                <ActionForm action={updateAction} confirm={t.isActive ? `Deactivate ${t.fullName}? They lose access immediately.` : undefined}>
                  <input type="hidden" name="id" value={t.id} />
                  <input type="hidden" name="op" value={t.isActive ? "deactivate" : "activate"} />
                  <SubmitButton variant={t.isActive ? "danger-soft" : "secondary"} size="xs">
                    {t.isActive ? "Deactivate" : "Reactivate"}
                  </SubmitButton>
                </ActionForm>
              </div>
            </li>
          ))}
        </ul>
      </Panel>
      <Panel title="Add a staff member" description="Everyone must set up an authenticator app after their first sign-in.">
        <ActionForm action={inviteAction} className="space-y-6" resetOnSuccess>
          <Input icon={<User aria-hidden />} label="Name" name="fullName" isRequired />
          <Input icon={<Mail aria-hidden />} label="Work email" name="email" type="email" isRequired />
          {sso && <Select icon={<KeyRound aria-hidden />} label="Sign-in method" description="Microsoft needs no email: add them here and they sign in with their work account." name="method" defaultValue="microsoft" options={[{ value: "microsoft", label: "Microsoft 365 (recommended)" }, { value: "email", label: "Email and password" }]} />}
          <Select icon={<ShieldCheck aria-hidden />} label="Role" description="Technicians run campaigns and requests. Read-only can view everything but change nothing." name="role" defaultValue="technician" options={Object.entries(ROLE_LABEL).map(([value, label]) => ({ value, label }))} />
          <SubmitButton pendingLabel="Adding…">Add staff member</SubmitButton>
        </ActionForm>
      </Panel>
    </div>
  );
}
