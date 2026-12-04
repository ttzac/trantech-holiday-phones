import type { ZodError } from "zod";

export type FieldErrors = Record<string, string>;
export type FormState = { ok?: boolean; error?: string; message?: string; link?: string; fieldErrors?: FieldErrors } | undefined;

/**
 * Turn a zod failure into an action result: the first message per field (keyed by the
 * form control's `name`, which matches the schema key) plus a summary for the alert.
 */
export function zodFail(err: ZodError, prefix = ""): { error: string; fieldErrors: FieldErrors } {
  const fieldErrors: FieldErrors = {};
  for (const issue of err.issues) {
    const key = String(issue.path[0] ?? "");
    if (key && !(key in fieldErrors)) fieldErrors[key] = issue.message;
  }
  const first = err.issues[0]?.message ?? "Check the form";
  const count = Object.keys(fieldErrors).length;
  return { error: prefix + (count > 1 ? `Fix the ${count} highlighted fields.` : first), fieldErrors };
}
