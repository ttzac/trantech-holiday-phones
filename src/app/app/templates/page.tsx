import { PhoneIncoming, Tag } from "lucide-react";
import { zodFail } from "@/lib/forms";
import type { Metadata } from "next";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { ActionForm } from "@/components/staff/action-form";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/ui/page-header";
import { Panel } from "@/components/ui/panel";
import { Select } from "@/components/ui/select";
import { SubmitButton } from "@/components/ui/submit-button";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { asStaff, assertStaff, audit, can, PermissionError, requireStaff } from "@/lib/auth/staff";
import { GREETING_VARIABLES, renderTemplate } from "@/lib/greeting";
import { logError } from "@/lib/http";
import { CALL_OPTION_LABELS } from "@/lib/portal/schema";

export const metadata: Metadata = { title: "Greeting templates" };

type State = { ok?: boolean; error?: string; message?: string } | undefined;
const OPTIONS = ["greeting_voicemail", "greeting_only", "message_disconnect", "forward", "any"] as const;
const schema = z.object({
  name: z.string().trim().min(2, "Enter a name").max(80),
  callOption: z.enum(OPTIONS),
  body: z.string().trim().min(10, "The greeting is too short").max(2000),
  isDefault: z.boolean(),
  isActive: z.boolean(),
});

async function saveTemplate(_: State, form: FormData): Promise<State> {
  "use server";
  const id = String(form.get("id") ?? "") || null;
  const p = schema.safeParse({ ...Object.fromEntries(form), isDefault: form.get("isDefault") === "on", isActive: form.get("isActive") !== "off" && (form.get("isActive") === "on" || !id) });
  if (!p.success) return zodFail(p.error);
  try {
    const staff = await assertStaff("operate");
    await asStaff(staff, async (tx) => {
      if (p.data.isDefault) await tx`update app.greeting_templates set is_default = false where call_option = ${p.data.callOption} and id is distinct from ${id}`;
      if (id) {
        await tx`update app.greeting_templates set name = ${p.data.name}, call_option = ${p.data.callOption}, body = ${p.data.body}, is_default = ${p.data.isDefault}, is_active = ${p.data.isActive}, updated_by = ${staff.id} where id = ${id}`;
      } else {
        await tx`insert into app.greeting_templates (name, call_option, body, is_default, updated_by) values (${p.data.name}, ${p.data.callOption}, ${p.data.body}, ${p.data.isDefault}, ${staff.id})`;
      }
      await audit(tx, "template.saved", { type: "greeting_template", id }, `${id ? "Updated" : "Created"} greeting template “${p.data.name}”`);
    });
    revalidatePath("/app/templates");
    return { ok: true, message: "Saved." };
  } catch (e) {
    if (e instanceof PermissionError) return { error: e.message };
    logError("template.save", e);
    return { error: "Couldn't save the template." };
  }
}

const SAMPLE = { business_name: "Harbourside Dental", holiday_name: "the Christmas and New Year break", closed_from: "Wednesday 24 December", reopen_date: "Monday 5 January", reopen_time: "8:30 am", forward_number: "0412 345 678", emergency_sentence: " For urgent matters, please call 0400 000 000." };

export default async function TemplatesPage() {
  const staff = await requireStaff();
  const operate = can(staff, "operate");
  const templates = await asStaff(staff, (tx) => tx<{ id: string; name: string; callOption: string; body: string; isDefault: boolean; isActive: boolean }[]>`
    select id, name, call_option, body, is_default, is_active from app.greeting_templates order by is_active desc, sort_order, name`);

  const form = (t?: (typeof templates)[number]) => (
    <ActionForm action={saveTemplate} className="flex flex-col gap-group" resetOnSuccess={!t}>
      {t && <input type="hidden" name="id" value={t.id} />}
      <fieldset disabled={!operate} className="flex flex-col gap-group">
        <div className="grid gap-x-6 gap-y-6 sm:grid-cols-2">
          <Input icon={<Tag aria-hidden />} label="Name" name="name" isRequired defaultValue={t?.name} />
          <Select icon={<PhoneIncoming aria-hidden />} label="For" name="callOption" defaultValue={t?.callOption ?? "greeting_voicemail"} options={OPTIONS.map((o) => ({ value: o, label: o === "any" ? "Any call option" : CALL_OPTION_LABELS[o] }))} />
        </div>
        <Textarea label="Wording" name="body" isRequired defaultValue={t?.body} rows={5} />
        <div className="flex flex-wrap gap-x-6 gap-y-3">
          <Checkbox name="isDefault" value="on" defaultSelected={t?.isDefault}>
            Default for this option
          </Checkbox>
          {t && (
            <Switch name="isActive" value="on" defaultSelected={t.isActive}>
              Offered to clients
            </Switch>
          )}
        </div>
        {operate && (
          <SubmitButton variant="secondary" size="sm">
            {t ? "Save template" : "Add template"}
          </SubmitButton>
        )}
      </fieldset>
    </ActionForm>
  );

  return (
    <>
      <PageHeader title="Greeting templates" description="Recommended wording clients can use as-is or edit. Variables fill in automatically from each client's answers." />
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="flex flex-col gap-group">
          {templates.map((t) => (
            <Panel key={t.id} title={t.name} description={`${t.callOption === "any" ? "Any call option" : CALL_OPTION_LABELS[t.callOption as keyof typeof CALL_OPTION_LABELS]}${t.isDefault ? " · default" : ""}${t.isActive ? "" : " · retired"}`}>
              <p className="mb-4 rounded-md bg-subtle px-4 py-3 text-base leading-relaxed text-fg">{renderTemplate(t.body, SAMPLE)}</p>
              <details>
                <summary className="cursor-pointer rounded-xs text-base font-medium text-accent-text outline-none hover:underline focus-visible:shadow-focus">Edit</summary>
                <div className="mt-3">{form(t)}</div>
              </details>
            </Panel>
          ))}
          {operate && <Panel title="New template">{form()}</Panel>}
        </div>
        <Panel title="Variables">
          <ul className="flex flex-col gap-item text-base">
            {GREETING_VARIABLES.map((v) => (
              <li key={v.key}>
                <code className="font-mono text-sm text-fg">{`{{${v.key}}}`}</code>
                <span className="block text-fg-secondary">{v.label}</span>
              </li>
            ))}
          </ul>
          <p className="mt-4 text-sm text-fg-muted">Previews use sample details. Keep greetings under about 30 seconds read aloud.</p>
        </Panel>
      </div>
    </>
  );
}
