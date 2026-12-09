"use client";

import { useState } from "react";
import { loadRevisionAction } from "@/app/app/our-hours/actions";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { StatusBadge } from "@/components/ui/status-badge";
import { arrangementTitle, describeArrangement } from "@/lib/portal/arrangements";
import type { HolidayOption } from "@/lib/portal/presets";
import { CALL_OPTION_LABELS, type Draft } from "@/lib/portal/schema";
import { formatInstant } from "@/lib/time";

export type RevisionItem = { revisionNumber: number; savedAt: string; savedByName: string | null; note: string | null; arrangements: number };

/** Every saved version of TranTech's arrangements, with who saved it and whether it was recorded as applied. View only. */
export function HistoryModal({ isOpen, onClose, revisions, appliedRevision, timezone, holidays }: { isOpen: boolean; onClose: () => void; revisions: RevisionItem[]; appliedRevision: number | null; timezone: string; holidays: HolidayOption[] }) {
  const [viewing, setViewing] = useState<{ number: number; draft: Draft } | null>(null);
  const [loading, setLoading] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);

  async function view(n: number) {
    setLoading(n);
    setFailed(false);
    const r = await loadRevisionAction(n);
    setLoading(null);
    if (r) setViewing({ number: n, draft: r.draft });
    else setFailed(true);
  }

  return (
    <Modal isOpen={isOpen} onOpenChange={(o) => !o && (setViewing(null), onClose())} size="lg" title={viewing ? `Version ${viewing.number}` : "History"} description={viewing ? "Read only. This is what was saved." : "Saved versions of our arrangements."}>
      {viewing ? (
        <div className="flex flex-col gap-4">
          <Button size="sm" variant="secondary" className="self-start" onPress={() => setViewing(null)}>
            Back to history
          </Button>
          {viewing.draft.periods.length === 0 ? (
            <p className="text-sm text-fg-secondary">This version had no holiday arrangements.</p>
          ) : (
            <ul className="flex flex-col gap-3">
              {viewing.draft.periods.map((p) => {
                const d = describeArrangement(p);
                return (
                  <li key={p.id} className="rounded-md bg-subtle p-3">
                    <p className="text-sm font-medium text-fg">{arrangementTitle(p, holidays)}</p>
                    <p className="text-sm text-fg-secondary">{d.when}</p>
                    {d.detail && <p className="text-sm text-fg-muted">{d.detail}</p>}
                  </li>
                );
              })}
            </ul>
          )}
          <p className="text-sm text-fg-secondary">Incoming calls: {viewing.draft.callOption ? CALL_OPTION_LABELS[viewing.draft.callOption] : "not chosen"}</p>
          {viewing.draft.greetingText.trim() && <p className="whitespace-pre-line rounded-md bg-subtle p-3 text-sm text-fg-secondary">{viewing.draft.greetingText}</p>}
          {viewing.draft.greetingMode === "audio" && viewing.draft.greetingAudio && <audio controls preload="none" src={`/api/staff/own-greeting-audio?id=${encodeURIComponent(viewing.draft.greetingAudio.id)}`} className="w-full" aria-label="Saved greeting" />}
        </div>
      ) : revisions.length === 0 ? (
        <p className="text-sm text-fg-secondary">Nothing has been saved yet.</p>
      ) : (
        <ul className="flex flex-col divide-y divide-line">
          {revisions.map((r) => (
            <li key={r.revisionNumber} className="flex items-center justify-between gap-3 py-3">
              <div className="min-w-0">
                <p className="flex flex-wrap items-center gap-2 text-sm font-medium text-fg">
                  Version {r.revisionNumber}
                  {appliedRevision !== null && r.revisionNumber === appliedRevision && <StatusBadge tone="success">Applied in Maxo</StatusBadge>}
                </p>
                <p className="text-sm text-fg-secondary">
                  Saved {formatInstant(r.savedAt, timezone)}
                  {r.savedByName ? ` by ${r.savedByName}` : ""} · {r.arrangements} {r.arrangements === 1 ? "arrangement" : "arrangements"}
                </p>
                {r.note && <p className="text-sm text-fg-muted">{r.note}</p>}
              </div>
              <Button size="sm" variant="secondary" isPending={loading === r.revisionNumber} onPress={() => view(r.revisionNumber)}>
                View
              </Button>
            </li>
          ))}
        </ul>
      )}
      {failed && <p className="mt-3 text-sm text-error-text">That version couldn&apos;t be loaded.</p>}
    </Modal>
  );
}
