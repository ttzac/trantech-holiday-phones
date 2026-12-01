"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { asStaff, assertStaff, audit, PermissionError } from "@/lib/auth/staff";
import { logError } from "@/lib/http";
import { isValidDate } from "@/lib/time";

export type ActionState = { ok?: boolean; error?: string; message?: string } | undefined;

const schema = z.object({
  jurisdictions: z.array(z.enum(["QLD", "NSW", "ACT", "VIC", "TAS", "SA", "NT", "WA"])).min(1, "Choose at least one state"),
  holidayDate: z.string().refine(isValidDate, "Enter a valid date"),
  name: z.string().trim().min(2, "Enter a name").max(120),
  regionalNote: z.string().trim().max(200).transform((v) => v || null),
  partDayStart: z.string().regex(/^(\d{2}:\d{2})?$/).transform((v) => v || null),
  sourceName: z.string().trim().min(2, "Say where this date comes from").max(200),
  sourceUrl: z.string().trim().url().startsWith("https://", "Use an https:// link").or(z.literal("")).transform((v) => v || null),
  notes: z.string().max(1000).default(""),
});

export async function addHolidayAction(_: ActionState, form: FormData): Promise<ActionState> {
  const p = schema.safeParse({ ...Object.fromEntries(form), jurisdictions: form.getAll("jurisdictions") });
  if (!p.success) return { error: p.error.issues[0].message };
  try {
    const staff = await assertStaff("operate");
    await asStaff(staff, async (tx) => {
      for (const j of p.data.jurisdictions) {
        await tx`
          insert into app.holidays (jurisdiction, holiday_date, name, regional_note, part_day_start, part_day_end, source_name, source_url, retrieved_at, verification_status, verified_by, notes)
          values (${j}, ${p.data.holidayDate}, ${p.data.name}, ${p.data.regionalNote}, ${p.data.partDayStart}, ${p.data.partDayStart ? "23:59:59" : null},
                  ${p.data.sourceName}, ${p.data.sourceUrl}, now(), 'staff_override', ${staff.id}, ${p.data.notes})
          on conflict (jurisdiction, holiday_date, name) do nothing`;
      }
      await audit(tx, "holiday.added", { type: "holiday" }, `Added ${p.data.name} on ${p.data.holidayDate} (${p.data.jurisdictions.join(", ")})`, { source: p.data.sourceName });
    });
    revalidatePath("/app/holidays");
    return { ok: true, message: "Holiday added." };
  } catch (e) {
    if (e instanceof PermissionError) return { error: e.message };
    logError("holiday.add", e);
    return { error: "Couldn't save the holiday." };
  }
}

export async function toggleHolidayAction(form: FormData) {
  const staff = await assertStaff("operate");
  const id = z.string().uuid().parse(form.get("id"));
  const op = String(form.get("op"));
  await asStaff(staff, async (tx) => {
    const [h] = await tx<{ name: string; holidayDate: string; jurisdiction: string }[]>`
      update app.holidays set
        is_hidden = case when ${op} = 'hide' then true when ${op} = 'show' then false else is_hidden end,
        verification_status = case when ${op} = 'verify' then 'verified' else verification_status end,
        verified_by = case when ${op} = 'verify' then ${staff.id}::uuid else verified_by end
      where id = ${id} returning name, holiday_date, jurisdiction`;
    if (h) await audit(tx, `holiday.${op === "verify" ? "verified" : op === "hide" ? "hidden" : "shown"}`, { type: "holiday", id }, `${op} ${h.name} ${h.holidayDate} (${h.jurisdiction})`);
  });
  revalidatePath("/app/holidays");
}
