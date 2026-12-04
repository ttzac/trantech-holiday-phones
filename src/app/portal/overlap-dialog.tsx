"use client";

import { CalendarRange } from "lucide-react";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { ChoiceCard, ChoiceCardGroup } from "@/components/ui/choice-card";
import { Modal } from "@/components/ui/modal";
import { describePeriod } from "@/lib/portal/presets";
import { applyOverlapFix, findOverlap, overlapFixes, periodName } from "@/lib/portal/overlap";
import type { Period } from "@/lib/portal/schema";

/**
 * Shows the first pair of overlapping date ranges and a few ready-made fixes.
 * After a fix it moves on to the next overlap, and closes once there are none.
 */
export function OverlapDialog({ isOpen, onOpenChange, periods, timezone, onApply }: { isOpen: boolean; onOpenChange: (open: boolean) => void; periods: Period[]; timezone: string; onApply: (periods: Period[]) => void }) {
  const overlap = useMemo(() => findOverlap(periods, timezone), [periods, timezone]);
  const open = isOpen && overlap !== null;
  if (!overlap) return null;
  // Re-mount per pair so the recommended fix is pre-selected each time.
  return <OverlapDialogBody key={`${overlap.a.id}:${overlap.b.id}`} isOpen={open} onOpenChange={onOpenChange} periods={periods} timezone={timezone} onApply={onApply} a={overlap.a} b={overlap.b} />;
}

function OverlapDialogBody({ isOpen, onOpenChange, periods, timezone, onApply, a, b }: { isOpen: boolean; onOpenChange: (open: boolean) => void; periods: Period[]; timezone: string; onApply: (periods: Period[]) => void; a: Period; b: Period }) {
  const fixes = useMemo(() => overlapFixes(a, b, timezone, () => crypto.randomUUID()), [a, b, timezone]);
  const [choice, setChoice] = useState(fixes[0]?.id ?? "");
  const fix = fixes.find((f) => f.id === choice);

  function apply() {
    if (!fix) return;
    const next = applyOverlapFix(periods, a, b, fix);
    onApply(next);
    if (!findOverlap(next, timezone)) onOpenChange(false);
  }

  return (
    <Modal
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      title="Two of your dates overlap"
      description="Pick how you'd like to fix it. You can still change the dates afterwards."
      footer={(close) => (
        <>
          <Button variant="ghost" onPress={close}>
            I&apos;ll fix it myself
          </Button>
          <Button variant="primary" onPress={apply} isDisabled={!fix}>
            Fix it
          </Button>
        </>
      )}
    >
      <div className="flex flex-col gap-5">
        <ul className="flex flex-col gap-2">
          {[a, b].map((p) => (
            <li key={p.id} className="flex items-start gap-3 rounded-md bg-subtle px-4 py-3">
              <CalendarRange className="mt-0.5 size-4 shrink-0 text-fg-muted" aria-hidden />
              <span className="min-w-0">
                <span className="block text-base font-medium text-fg">{periodName(p)}</span>
                <span className="block text-sm text-fg-secondary">{describePeriod(p, timezone)}</span>
              </span>
            </li>
          ))}
        </ul>
        <ChoiceCardGroup aria-label="How to fix the overlap" value={choice} onChange={setChoice}>
          {fixes.map((f, i) => (
            <ChoiceCard
              key={f.id}
              value={f.id}
              title={i === 0 ? `${f.title} (recommended)` : f.title}
              description={
                <span className="flex flex-col gap-0.5">
                  {f.result.map((line, j) => (
                    <span key={j}>{line}</span>
                  ))}
                </span>
              }
            />
          ))}
        </ChoiceCardGroup>
      </div>
    </Modal>
  );
}
