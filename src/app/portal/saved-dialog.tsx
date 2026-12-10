"use client";

import { Check } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { arrangementTitle, describeArrangement } from "@/lib/portal/arrangements";
import type { HolidayOption } from "@/lib/portal/presets";
import type { Period } from "@/lib/portal/schema";

/**
 * Shown after any date or time is saved. It lists everything planned so far, marks what was just
 * saved, and asks one question: add something else, or send it to TranTech. Nothing is sent from
 * here except through the usual Review and send dialog.
 */
export function SavedDialog({
  isOpen,
  justId,
  periods,
  holidays,
  onClose,
  onAddMore,
  onSend,
}: {
  isOpen: boolean;
  justId: string | null;
  periods: Period[];
  holidays: HolidayOption[];
  onClose: () => void;
  onAddMore: () => void;
  onSend: () => void;
}) {
  const sorted = [...periods].sort((a, b) => a.startDate.localeCompare(b.startDate));
  return (
    <Modal isOpen={isOpen} onOpenChange={(o) => !o && onClose()} title="Saved" description="This is everything you've set up so far.">
      <div className="flex flex-col gap-group">
        <ul className="flex flex-col gap-item">
          {sorted.map((p) => {
            const d = describeArrangement(p);
            const isJust = p.id === justId;
            return (
              <li key={p.id} className={isJust ? "flex items-start gap-3 rounded-md bg-success-soft p-3 ring-1 ring-inset ring-success-border" : "flex items-start gap-3 rounded-md bg-surface p-3 ring-1 ring-inset ring-line"}>
                <span className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full bg-success text-white">
                  <Check size={14} aria-hidden />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-base font-medium text-fg">{arrangementTitle(p, holidays)}</p>
                  <p className="text-base text-fg">{d.when}</p>
                  {d.detail && <p className="text-sm text-fg-secondary">{d.detail}</p>}
                </div>
                {isJust && <Badge tone="success" size="sm">Just saved</Badge>}
              </li>
            );
          })}
          {sorted.length === 0 && <li className="text-base text-fg-secondary">No dates are set yet.</li>}
        </ul>
        <div className="flex flex-col gap-item">
          <p className="text-base font-medium text-fg">Do you need to add anything else?</p>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button variant="secondary" size="lg" onPress={onAddMore} className="sm:flex-1">
              Add another date or time
            </Button>
            <Button variant="primary" size="lg" onPress={onSend} isDisabled={sorted.length === 0} className="sm:flex-1">
              No, send to TranTech
            </Button>
          </div>
          <p className="text-sm text-fg-muted">You&apos;ll check everything once more before it&apos;s sent.</p>
          <Button variant="ghost" size="sm" onPress={onClose} className="self-start">
            Back to calendar
          </Button>
        </div>
      </div>
    </Modal>
  );
}
