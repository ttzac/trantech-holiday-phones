"use server";

import { zodFail, type FormState } from "@/lib/forms";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { assertStaff, PermissionError } from "@/lib/auth/staff";
import { dispatchOutboxSoon } from "@/lib/email/dispatch";
import { logError } from "@/lib/http";
import {
  addParticipants,
  createCampaign,
  deleteCampaign,
  duplicateCampaign,
  launchCampaign,
  revealInvitationLink,
  revokeInvitation,
  rotateInvitation,
  sendReminderNow,
  setCampaignStatus,
  setParticipantExcluded,
  updateCampaign,
  type CampaignInput,
} from "@/lib/staff/campaigns";
import { isValidDate } from "@/lib/time";

export type ActionState = FormState;

const date = z.string().refine(isValidDate, "Enter a valid date");
const schema = z
  .object({
    name: z.string().trim().min(3, "Give the campaign a name").max(120),
    kind: z.enum(["christmas", "easter", "public_holiday", "shutdown", "custom"]),
    periodStart: date,
    periodEnd: date,
    responseDeadline: z.union([date, z.literal("")]).transform((v) => v || null),
    invitationExpiresOn: date,
    sendAt: z.string().optional().transform((v) => (v ? new Date(`${v}:00+10:00`) : null)),
    reminderIntervalDays: z.coerce.number().int().min(1).max(30),
    maxReminders: z.coerce.number().int().min(0).max(10),
    introMessage: z.string().max(1000).default(""),
    holidayPhrase: z.string().trim().max(80).default(""),
    defaultTemplateId: z.string().uuid().or(z.literal("")).transform((v) => v || null),
    holidayIds: z.array(z.string().uuid()).max(100),
  })
  .refine((v) => v.periodEnd >= v.periodStart, { message: "The period ends before it starts", path: ["periodEnd"] })
  .refine((v) => !v.responseDeadline || v.responseDeadline <= v.periodEnd, { message: "The reply-by date must be before the period ends", path: ["responseDeadline"] })
  .refine((v) => v.invitationExpiresOn >= v.periodStart, { message: "Links should stay valid at least until the period starts", path: ["invitationExpiresOn"] });

function parse(form: FormData): { data: CampaignInput } | { fail: NonNullable<FormState> } {
  const parsed = schema.safeParse({ ...Object.fromEntries(form), holidayIds: form.getAll("holidayIds") });
  if (!parsed.success) return { fail: zodFail(parsed.error) };
  return { data: parsed.data };
}

function fail(e: unknown, scope: string): ActionState {
  if (e instanceof PermissionError) return { error: e.message };
  if (e instanceof Error && !("code" in e)) return { error: e.message };
  logError(scope, e);
  return { error: "Something went wrong and nothing was changed. Try again." };
}

export async function createCampaignAction(_: ActionState, form: FormData): Promise<ActionState> {
  const p = parse(form);
  if ("fail" in p) return p.fail;
  let id: string;
  try {
    id = await createCampaign(await assertStaff("operate"), p.data);
  } catch (e) {
    return fail(e, "campaign.create");
  }
  redirect(`/app/campaigns/${id}`);
}

export async function updateCampaignAction(_: ActionState, form: FormData): Promise<ActionState> {
  const id = String(form.get("id"));
  const p = parse(form);
  if ("fail" in p) return p.fail;
  try {
    await updateCampaign(await assertStaff("operate"), id, p.data);
  } catch (e) {
    return fail(e, "campaign.update");
  }
  redirect(`/app/campaigns/${id}`);
}

export async function addClientsAction(_: ActionState, form: FormData): Promise<ActionState> {
  const id = String(form.get("id"));
  const clientIds = form.getAll("clientIds").map(String).filter((v) => /^[0-9a-f-]{36}$/.test(v));
  if (!clientIds.length) return { error: "Select at least one client." };
  try {
    const r = await addParticipants(await assertStaff("operate"), id, clientIds);
    dispatchOutboxSoon();
    revalidatePath(`/app/campaigns/${id}`);
    return { ok: true, message: `Added ${r.added} client${r.added === 1 ? "" : "s"}${r.invited ? ` and issued ${r.invited} invitation${r.invited === 1 ? "" : "s"}` : ""}.` };
  } catch (e) {
    return fail(e, "campaign.add");
  }
}

export async function launchAction(_: ActionState, form: FormData): Promise<ActionState> {
  const id = String(form.get("id"));
  try {
    const r = await launchCampaign(await assertStaff("operate"), id);
    dispatchOutboxSoon();
    revalidatePath(`/app/campaigns/${id}`);
    return { ok: true, message: r.scheduled ? `Scheduled. ${r.invited} invitations will be emailed at the send time.` : `Launched. ${r.invited} invitations issued and queued for email.` };
  } catch (e) {
    return fail(e, "campaign.launch");
  }
}

export async function statusAction(_: ActionState, form: FormData): Promise<ActionState> {
  const id = String(form.get("id"));
  const action = z.enum(["pause", "resume", "close", "archive", "reopen"]).parse(form.get("action"));
  try {
    await setCampaignStatus(await assertStaff("operate"), id, action);
    revalidatePath(`/app/campaigns/${id}`);
    return { ok: true };
  } catch (e) {
    return fail(e, "campaign.status");
  }
}

export async function duplicateAction(_: ActionState, form: FormData): Promise<ActionState> {
  let newId: string;
  try {
    newId = await duplicateCampaign(await assertStaff("operate"), String(form.get("id")));
  } catch (e) {
    return fail(e, "campaign.duplicate");
  }
  redirect(`/app/campaigns/${newId}/edit?duplicated=1`);
}

export async function deleteCampaignAction(_: ActionState, form: FormData): Promise<ActionState> {
  const id = String(form.get("id"));
  if (!/^[0-9a-f-]{36}$/.test(id)) return { error: "Campaign not found" };
  try {
    await deleteCampaign(await assertStaff("admin"), id, String(form.get("confirmName") ?? ""));
  } catch (e) {
    return fail(e, "campaign.delete");
  }
  revalidatePath("/app/campaigns");
  redirect("/app/campaigns?deleted=1");
}

export async function participantAction(_: ActionState, form: FormData): Promise<ActionState> {
  const id = String(form.get("id"));
  const op = String(form.get("op"));
  const invitationId = String(form.get("invitationId") ?? "");
  try {
    const staff = await assertStaff("operate");
    let result: ActionState = { ok: true };
    if (op === "exclude" || op === "include") await setParticipantExcluded(staff, id, String(form.get("participantId")), op === "exclude");
    else if (op === "copy") result = { ok: true, link: await revealInvitationLink(staff, invitationId) };
    else if (op === "rotate") {
      await rotateInvitation(staff, invitationId, { send: form.get("send") === "1" });
      result = { ok: true, message: "New link issued. The old link no longer works." };
    } else if (op === "revoke") {
      await revokeInvitation(staff, invitationId, "Revoked by staff");
      result = { ok: true, message: "Link revoked." };
    } else if (op === "remind") {
      await sendReminderNow(staff, invitationId);
      result = { ok: true, message: "Reminder queued." };
    }
    dispatchOutboxSoon();
    revalidatePath(`/app/campaigns/${id}`);
    return result;
  } catch (e) {
    return fail(e, "campaign.participant");
  }
}
