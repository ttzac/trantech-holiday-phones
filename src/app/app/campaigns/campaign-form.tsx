"use client";

import { startTransition, useActionState, useMemo, useState } from "react";
import { Form } from "react-aria-components";
import { CalendarClock, CalendarRange, Clock, FileText, Hash, Megaphone, MessageSquareText, Repeat, Tag } from "lucide-react";
import { FormSection } from "@/components/ui/form-section";
import { FormPendingContext } from "@/components/ui/submit-button";
import { Alert } from "@/components/ui/alert";
import { Checkbox } from "@/components/ui/checkbox";
import { DatePicker } from "@/components/ui/date-picker";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { SubmitButton } from "@/components/ui/submit-button";
import { Textarea } from "@/components/ui/textarea";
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
  const [state, formAction, isPending] = useActionState(action, undefined);
  const [start, setStart] = useState(values.periodStart);
  const [end, setEnd] = useState(values.periodEnd);
  const [selected, setSelected] = useState(new Set(values.holidayIds));
  const [sendDate, setSendDate] = useState(values.sendAt.slice(0, 10));
  const [sendTime, setSendTime] = useState(values.sendAt.slice(11, 16));
  const inRange = useMemo(() => {
    if (!start || !end) return [];
    const grouped = new Map<string, Holiday[]>();
    for (const h of holidays.filter((h) => h.holidayDate >= start && h.holidayDate <= end)) {
      const key = `${h.holidayDate}|${h.name}`;
      grouped.set(key, [...(grouped.get(key) ?? []), h]);
    }
    return [...grouped.entries()].map(([key, hs]) => ({ key, date: hs[0].holidayDate, name: hs[0].name, items: hs }));
  }, [holidays, start, end]);
  const marks = useMemo(() => Object.fromEntries(holidays.map((h) => [h.holidayDate, h.name])), [holidays]);

  return (
    <Form
      validationErrors={state?.fieldErrors}
      className="space-y-10"
      onSubmit={(e) => {
        // Not `action=`: React would reset every field after the reply and lose what was typed.
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        startTransition(() => formAction(data));
      }}
    >
    <FormPendingContext.Provider value={isPending}>
      {values.id && <input type="hidden" name="id" value={values.id} />}
      {state?.error && <Alert tone="error" title={state.error} />}

      <FormSection icon={<Megaphone aria-hidden />} title="Campaign" description="What clients will see in their invitation.">
        <Input className="sm:col-span-2" icon={<Tag aria-hidden />} label="Campaign name" name="name" isRequired minLength={3} defaultValue={values.name} maxLength={120} description="Clients see this, e.g. “Christmas and New Year 2026”." />
        <Select icon={<Megaphone aria-hidden />} label="Type" name="kind" defaultValue={values.kind} options={Object.entries(CAMPAIGN_KIND).map(([value, label]) => ({ value, label }))} />
        <Input label="Greeting phrase" name="holidayPhrase" defaultValue={values.holidayPhrase} maxLength={80} description="Optional. Completes “Our office is closed for …”, e.g. “the Christmas and New Year break”." />
      </FormSection>

      <FormSection icon={<CalendarRange aria-hidden />} title="Dates" description="When the closure happens and how long links stay open.">
        <DatePicker label="First closed day (typical)" name="periodStart" isRequired value={start} onChange={setStart} marks={marks} description="Used to pre-fill client dates. Clients can change them." />
        <DatePicker label="Last closed day (typical)" name="periodEnd" isRequired value={end} min={start || undefined} onChange={setEnd} marks={marks} />
        <DatePicker label="Reply by" name="responseDeadline" defaultValue={values.responseDeadline} max={end || undefined} description="Optional. Reminders stop after this date." />
        <DatePicker label="Links expire after" name="invitationExpiresOn" isRequired defaultValue={values.invitationExpiresOn} description="Clients can update their request until then." />
      </FormSection>

      {inRange.length > 0 && (
        <fieldset>
          <legend className="text-lg font-semibold text-fg">Public holidays in this period</legend>
          <p className="mb-4 mt-1 text-base text-fg-secondary">Selected holidays are shown first to clients in those states. Others in their state are still suggested.</p>
          <div className="grid gap-3 sm:grid-cols-2">
            {inRange.map((g) => {
              const checked = g.items.every((h) => selected.has(h.id));
              return (
                <div key={g.key} className="rounded-md border border-line bg-surface px-4 py-3.5 has-[[data-selected]]:border-accent-soft-border has-[[data-selected]]:bg-accent-soft">
                  <Checkbox
                    isSelected={checked}
                    onChange={(on) =>
                      setSelected((s) => {
                        const n = new Set(s);
                        for (const h of g.items) {
                          if (on) n.add(h.id);
                          else n.delete(h.id);
                        }
                        return n;
                      })
                    }
                    className="items-start"
                  >
                    <span className="block text-base">
                      <span className="block font-medium text-fg">
                        {formatShortDate(g.date)} · {g.name}
                      </span>
                      <span className="block text-fg-muted">{g.items.map((h) => h.jurisdiction).join(", ")}</span>
                    </span>
                  </Checkbox>
                </div>
              );
            })}
          </div>
          {[...selected].map((id) => (
            <input key={id} type="hidden" name="holidayIds" value={id} />
          ))}
        </fieldset>
      )}

      <FormSection icon={<CalendarClock aria-hidden />} title="Sending and reminders" description="When invitations go out and how often we nudge clients.">
        <div className="space-y-2.5 sm:col-span-2">
          <div className="grid max-w-md grid-cols-[minmax(0,1fr)_140px] gap-3">
            <DatePicker label="Send invitations at" value={sendDate} onChange={setSendDate} isDisabled={launched} />
            <Input icon={<Clock aria-hidden />} label="Time" type="time" value={sendTime} onChange={setSendTime} isDisabled={launched} inputClassName="tabular" />
          </div>
          <p className="text-sm text-fg-muted">{launched ? "Optional. Already launched." : "Optional. Brisbane time. Leave empty to send on launch."}</p>
          {!launched && <input type="hidden" name="sendAt" value={sendDate && sendTime ? `${sendDate}T${sendTime}` : ""} />}
        </div>
        <Input icon={<Repeat aria-hidden />} label="Remind every (days)" name="reminderIntervalDays" type="number" inputMode="numeric" isRequired defaultValue={String(values.reminderIntervalDays)} inputClassName="tabular" />
        <Input icon={<Hash aria-hidden />} label="Maximum reminders" name="maxReminders" type="number" inputMode="numeric" isRequired defaultValue={String(values.maxReminders)} inputClassName="tabular" />
      </FormSection>

      <FormSection icon={<FileText aria-hidden />} title="Message and greeting" description="Optional wording for the invitation and the phone greeting.">
        <Textarea className="sm:col-span-2" label="Message in the invitation" name="introMessage" defaultValue={values.introMessage} maxLength={1000} description="Optional. Replaces the standard first paragraph. Keep it short." />
        <Select icon={<MessageSquareText aria-hidden />} label="Recommended greeting" name="defaultTemplateId" defaultValue={values.defaultTemplateId} options={[{ value: "", label: "Standard for each call option" }, ...templates.map((t) => ({ value: t.id, label: t.name }))]} />
      </FormSection>

      <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line pt-8">
        <SubmitButton size="lg" pendingLabel="Saving…">
          {submitLabel}
        </SubmitButton>
      </div>
    </FormPendingContext.Provider>
    </Form>
  );
}
