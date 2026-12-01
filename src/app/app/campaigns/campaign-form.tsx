"use client";

import { useActionState, useMemo, useState } from "react";
import { Field, Notice } from "@/components/ui";
import { SubmitButton } from "@/components/ui/client";
import { CAMPAIGN_KIND } from "@/lib/labels";
import { formatShortDate } from "@/lib/time";
import type { ActionState } from "./actions";

type Holiday = { id: string; name: string; holidayDate: string; jurisdiction: string; regionalNote: string | null };
type Values = {
  id?: string;
  name: string;
  kind: string;
  periodStart: string;
  periodEnd: string;
  responseDeadline: string;
  invitationExpiresOn: string;
  sendAt: string;
  reminderIntervalDays: number;
  maxReminders: number;
  introMessage: string;
  holidayPhrase: string;
  defaultTemplateId: string;
  holidayIds: string[];
};

export function CampaignForm({ action, values, holidays, templates, submitLabel, launched }: { action: (s: ActionState, f: FormData) => Promise<ActionState>; values: Values; holidays: Holiday[]; templates: { id: string; name: string }[]; submitLabel: string; launched: boolean }) {
  const [state, formAction] = useActionState(action, undefined);
  const [start, setStart] = useState(values.periodStart);
  const [end, setEnd] = useState(values.periodEnd);
  const [selected, setSelected] = useState(new Set(values.holidayIds));
  const inRange = useMemo(() => {
    if (!start || !end) return [];
    const grouped = new Map<string, Holiday[]>();
    for (const h of holidays.filter((h) => h.holidayDate >= start && h.holidayDate <= end)) {
      const key = `${h.holidayDate}|${h.name}`;
      grouped.set(key, [...(grouped.get(key) ?? []), h]);
    }
    return [...grouped.entries()].map(([key, hs]) => ({ key, date: hs[0].holidayDate, name: hs[0].name, items: hs }));
  }, [holidays, start, end]);

  return (
    <form action={formAction} className="space-y-8">
      {values.id && <input type="hidden" name="id" value={values.id} />}
      {state?.error && <Notice tone="danger">{state.error}</Notice>}

      <section className="grid gap-4 sm:grid-cols-2">
        <Field label="Campaign name" htmlFor="name" className="sm:col-span-2" hint="Clients see this, e.g. “Christmas and New Year 2026”.">
          <input id="name" name="name" required defaultValue={values.name} className="control" maxLength={120} />
        </Field>
        <Field label="Type" htmlFor="kind">
          <select id="kind" name="kind" defaultValue={values.kind} className="control">
            {Object.entries(CAMPAIGN_KIND).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Greeting phrase" htmlFor="holidayPhrase" optional hint="Completes “Our office is closed for …”, e.g. “the Christmas and New Year break”.">
          <input id="holidayPhrase" name="holidayPhrase" defaultValue={values.holidayPhrase} className="control" maxLength={80} />
        </Field>
      </section>

      <section className="grid gap-4 sm:grid-cols-2">
        <Field label="First closed day (typical)" htmlFor="periodStart" hint="Used to pre-fill client dates. Clients can change them.">
          <input id="periodStart" name="periodStart" type="date" required value={start} onChange={(e) => setStart(e.target.value)} className="control" />
        </Field>
        <Field label="Last closed day (typical)" htmlFor="periodEnd">
          <input id="periodEnd" name="periodEnd" type="date" required value={end} min={start} onChange={(e) => setEnd(e.target.value)} className="control" />
        </Field>
        <Field label="Reply by" htmlFor="responseDeadline" optional hint="Reminders stop after this date.">
          <input id="responseDeadline" name="responseDeadline" type="date" defaultValue={values.responseDeadline} max={end} className="control" />
        </Field>
        <Field label="Links expire after" htmlFor="invitationExpiresOn" hint="Clients can update their request until then.">
          <input id="invitationExpiresOn" name="invitationExpiresOn" type="date" required defaultValue={values.invitationExpiresOn} className="control" />
        </Field>
      </section>

      {inRange.length > 0 && (
        <fieldset>
          <legend className="text-[13px] font-medium text-ink-2">Public holidays in this period</legend>
          <p className="mb-2 text-[12px] text-muted">Selected holidays are shown first to clients in those states. Others in their state are still suggested.</p>
          <div className="grid gap-1.5 sm:grid-cols-2">
            {inRange.map((g) => {
              const checked = g.items.every((h) => selected.has(h.id));
              return (
                <label key={g.key} className="choice py-2.5">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={(e) =>
                      setSelected((s) => {
                        const n = new Set(s);
                        for (const h of g.items) {
                          if (e.target.checked) n.add(h.id);
                          else n.delete(h.id);
                        }
                        return n;
                      })
                    }
                  />
                  <span className="text-[13px]">
                    <span className="block font-medium text-ink">
                      {formatShortDate(g.date)} · {g.name}
                    </span>
                    <span className="block text-muted">{g.items.map((h) => h.jurisdiction).join(", ")}</span>
                  </span>
                </label>
              );
            })}
          </div>
          {[...selected].map((id) => (
            <input key={id} type="hidden" name="holidayIds" value={id} />
          ))}
        </fieldset>
      )}

      <section className="grid gap-4 sm:grid-cols-3">
        <Field label="Send invitations at" htmlFor="sendAt" optional hint={launched ? "Already launched." : "Brisbane time. Leave empty to send on launch."}>
          <input id="sendAt" name="sendAt" type="datetime-local" defaultValue={values.sendAt} disabled={launched} className="control" />
        </Field>
        <Field label="Remind every (days)" htmlFor="reminderIntervalDays">
          <input id="reminderIntervalDays" name="reminderIntervalDays" type="number" min={1} max={30} required defaultValue={values.reminderIntervalDays} className="control tabular" />
        </Field>
        <Field label="Maximum reminders" htmlFor="maxReminders">
          <input id="maxReminders" name="maxReminders" type="number" min={0} max={10} required defaultValue={values.maxReminders} className="control tabular" />
        </Field>
      </section>

      <section className="grid gap-4 sm:grid-cols-2">
        <Field label="Message in the invitation" htmlFor="introMessage" optional hint="Replaces the standard first paragraph. Keep it short." className="sm:col-span-2">
          <textarea id="introMessage" name="introMessage" defaultValue={values.introMessage} maxLength={1000} className="control" />
        </Field>
        <Field label="Recommended greeting" htmlFor="defaultTemplateId" optional>
          <select id="defaultTemplateId" name="defaultTemplateId" defaultValue={values.defaultTemplateId} className="control">
            <option value="">Standard for each call option</option>
            {templates.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </Field>
      </section>

      <div className="flex justify-end border-t border-line pt-6">
        <SubmitButton size="lg" pendingLabel="Saving…">
          {submitLabel}
        </SubmitButton>
      </div>
    </form>
  );
}
