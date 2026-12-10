"use server";

import { type FormState } from "@/lib/forms";
import { revalidatePath } from "next/cache";
import { assertStaff, PermissionError } from "@/lib/auth/staff";
import { dispatchOutboxSoon } from "@/lib/email/dispatch";
import { logError } from "@/lib/http";
import {
  addNote,
  addRestoreTask,
  assignRequest,
  cancelRequest,
  completeFollowUp,
  markRequestSeen,
  reopenRequest,
  requestClarification,
  saveImplementationDetails,
  setChecklistItem,
  transitionRequest,
  WorkflowError,
} from "@/lib/staff/requests";

export type ActionState = FormState;

/** Called when a request is opened with something new from the client. Quiet: failures are ignored. */
export async function markSeenAction(id: string): Promise<void> {
  try {
    await markRequestSeen(await assertStaff("view"), id);
    revalidatePath("/app", "layout");
  } catch (e) {
    if (!(e instanceof PermissionError)) logError("requests.markSeen", e);
  }
}

async function run(id: string, fn: () => Promise<unknown>, success?: string): Promise<ActionState> {
  try {
    await fn();
    revalidatePath(`/app/requests/${id}`);
    return { ok: true, message: success };
  } catch (e) {
    if (e instanceof WorkflowError || e instanceof PermissionError) return { error: e.message };
    logError("requests.action", e);
    return { error: "Something went wrong and nothing was changed. Try again." };
  }
}

export async function transitionAction(_: ActionState, form: FormData): Promise<ActionState> {
  const id = String(form.get("id"));
  return run(id, async () => {
    const staff = await assertStaff("operate");
    await transitionRequest(staff, id, String(form.get("to")), String(form.get("reason") ?? "") || null);
    dispatchOutboxSoon();
  });
}

export async function reopenAction(_: ActionState, form: FormData): Promise<ActionState> {
  const id = String(form.get("id"));
  return run(id, async () => reopenRequest(await assertStaff("operate"), id, String(form.get("reason") ?? "")), "Reopened.");
}

export async function cancelAction(_: ActionState, form: FormData): Promise<ActionState> {
  const id = String(form.get("id"));
  return run(id, async () => cancelRequest(await assertStaff("operate"), id, String(form.get("reason") ?? "")), "Cancelled.");
}

export async function clarifyAction(_: ActionState, form: FormData): Promise<ActionState> {
  const id = String(form.get("id"));
  let emailed = false;
  const res = await run(id, async () => {
    emailed = (await requestClarification(await assertStaff("operate"), id, String(form.get("message") ?? ""))).emailed;
    dispatchOutboxSoon();
  });
  return res?.ok ? { ok: true, message: emailed ? "Question sent to the client." : "Saved. The client has no email on file — contact them directly." } : res;
}

export async function assignAction(_: ActionState, form: FormData): Promise<ActionState> {
  const id = String(form.get("id"));
  const assignee = String(form.get("assignee") ?? "");
  return run(id, async () => assignRequest(await assertStaff("operate"), id, assignee || null), "Assignment saved.");
}

export async function checklistAction(form: FormData) {
  const id = String(form.get("id"));
  const staff = await assertStaff("operate");
  const state = String(form.get("state")) as "pending" | "done" | "not_applicable";
  try {
    await setChecklistItem(staff, id, String(form.get("itemId")), state);
  } catch (e) {
    if (!(e instanceof WorkflowError)) logError("requests.checklist", e);
  }
  revalidatePath(`/app/requests/${id}`);
}

export async function detailsAction(_: ActionState, form: FormData): Promise<ActionState> {
  const id = String(form.get("id"));
  return run(
    id,
    async () =>
      saveImplementationDetails(await assertStaff("operate"), id, {
        maxoReference: String(form.get("maxoReference") ?? "").slice(0, 200),
        verificationNotes: String(form.get("verificationNotes") ?? "").slice(0, 4000),
        outstandingActions: String(form.get("outstandingActions") ?? "").slice(0, 4000),
      }),
    "Saved.",
  );
}

export async function noteAction(_: ActionState, form: FormData): Promise<ActionState> {
  const id = String(form.get("id"));
  return run(id, async () => addNote(await assertStaff("operate"), id, String(form.get("body") ?? "")));
}

export async function restoreTaskAction(form: FormData) {
  const id = String(form.get("id"));
  try {
    await addRestoreTask(await assertStaff("operate"), id);
  } catch (e) {
    if (!(e instanceof WorkflowError)) logError("requests.restore", e);
  }
  revalidatePath(`/app/requests/${id}`);
}

export async function followUpAction(form: FormData) {
  const id = String(form.get("id"));
  await completeFollowUp(await assertStaff("operate"), id, String(form.get("taskId")), String(form.get("status")) === "cancelled" ? "cancelled" : "done");
  revalidatePath(`/app/requests/${id}`);
}
