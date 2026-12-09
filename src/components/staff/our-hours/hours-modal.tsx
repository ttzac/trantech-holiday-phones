"use client";

import { useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { Select } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import type { TradingDay } from "@/lib/portal/presets";
import { timeOptions } from "@/lib/portal/arrangements";
import { validateOwnHours, type OwnHoursRow } from "@/lib/staff/own-hours-logic";

export const WEEKDAY_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
type Row = { isClosed: boolean; opens: string; closes: string };

const toRows = (hours: TradingDay[]): Row[] =>
  WEEKDAY_NAMES.map((_, i) => {
    const h = hours.find((x) => x.weekday === i);
    return h ? { isClosed: h.isClosed, opens: h.opens?.slice(0, 5) ?? "", closes: h.closes?.slice(0, 5) ?? "" } : { isClosed: false, opens: "", closes: "" };
  });

const NOT_SET = { value: "", label: "Not set" };

/** Normal weekly hours. Days start blank: nothing is ever filled in for you. */
export function EditHoursModal({ isOpen, onClose, hours, tzLabel, onSave }: { isOpen: boolean; onClose: () => void; hours: TradingDay[]; tzLabel: string; onSave: (rows: OwnHoursRow[]) => Promise<string | null> }) {
  return (
    <Modal isOpen={isOpen} onOpenChange={(o) => !o && onClose()} size="lg" title="Edit normal hours" description={`Times are in ${tzLabel}. Leave a day as "Not set" if you haven't decided it yet.`}>
      {isOpen && <Body hours={hours} onSave={onSave} onClose={onClose} />}
    </Modal>
  );
}

function Body({ hours, onSave, onClose }: { hours: TradingDay[]; onSave: (rows: OwnHoursRow[]) => Promise<string | null>; onClose: () => void }) {
  const [rows, setRows] = useState<Row[]>(() => toRows(hours));
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const patch = (i: number, p: Partial<Row>) => setRows((r) => r.map((x, k) => (k === i ? { ...x, ...p } : x)));
  const out: OwnHoursRow[] = rows.map((r, i) => ({ weekday: i, isClosed: r.isClosed, opens: r.isClosed ? null : r.opens || null, closes: r.isClosed ? null : r.closes || null }));
  const problems = validateOwnHours(out.filter((r) => r.isClosed || r.opens || r.closes));

  function copyFrom(i: number) {
    setRows((r) => r.map((x, k) => (k === i ? x : { ...r[i] })));
  }
  async function save() {
    if (Object.keys(problems).length) return setError("Fix the days marked below first.");
    setSaving(true);
    const e = await onSave(out);
    setSaving(false);
    if (e) setError(e);
    else onClose();
  }
  const opts = [NOT_SET, ...timeOptions()];
  return (
    <>
      <div>
        {hours.length === 0 && <p className="mb-3 text-sm text-fg-secondary">Not configured yet. Choose the hours for each day.</p>}
        <ul className="flex flex-col divide-y divide-line">
          {rows.map((r, i) => (
            <li key={i} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:gap-4">
              <div className="w-28 shrink-0 text-sm font-medium text-fg">{WEEKDAY_NAMES[i]}</div>
              <Switch isSelected={r.isClosed} onChange={(v) => patch(i, { isClosed: v })} aria-label={`${WEEKDAY_NAMES[i]} closed`}>
                Closed
              </Switch>
              {!r.isClosed && (
                <div className="flex flex-1 flex-wrap items-start gap-2">
                  <Select aria-label={`${WEEKDAY_NAMES[i]} opens`} size="sm" className="w-40" options={opts} value={r.opens} onChange={(v) => patch(i, { opens: v })} />
                  <span className="pt-1.5 text-sm text-fg-muted">to</span>
                  <Select aria-label={`${WEEKDAY_NAMES[i]} closes`} size="sm" className="w-40" options={opts} value={r.closes} onChange={(v) => patch(i, { closes: v })} />
                </div>
              )}
              <Button size="sm" variant="ghost" onPress={() => copyFrom(i)} aria-label={`Copy ${WEEKDAY_NAMES[i]} to other days`}>
                Copy to other days
              </Button>
              {problems[i] && <p className="text-sm text-error-text sm:basis-full">{problems[i]}</p>}
            </li>
          ))}
        </ul>
        {error && <Alert tone="error" title={error} className="mt-3" />}
      </div>
      <footer className="mt-4 flex justify-end gap-2 border-t border-line pt-3">
        <Button variant="secondary" onPress={onClose}>
          Cancel
        </Button>
        <Button variant="primary" isPending={saving} onPress={save}>
          Save hours
        </Button>
      </footer>
    </>
  );
}
