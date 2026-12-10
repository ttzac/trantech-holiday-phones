"use client";

import { useMemo, useState } from "react";
import { CallsEditor } from "@/components/shared/arrangement-editors/calls-editor";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { validateForSubmit, type Draft } from "@/lib/portal/schema";
import type { FlowCtx } from "../types";

/** Only these fields are written back, so everything else in the saved draft is left exactly as it was. */
const CALL_FIELDS = ["callOption", "forwardNumber", "callInstructions", "emergencyContact", "greetingEdited", "greetingMode"] as const;

export function pickCallFields(from: Draft): Partial<Draft> {
  const out: Record<string, unknown> = {};
  for (const k of CALL_FIELDS) out[k] = from[k];
  return out as Partial<Draft>;
}

/** Incoming calls in a focused dialog. Works on a local copy: Save applies it, Cancel discards it. */
export function CallsDialog({ draft, ctx, onSave, onClose }: { draft: Draft; ctx: FlowCtx; onSave: (patch: Partial<Draft>) => void; onClose: () => void }) {
  const [local, setLocal] = useState(draft);
  const [showIssues, setShowIssues] = useState(false);
  const issues = useMemo(
    () =>
      validateForSubmit({ ...local, operation: local.operation === "normal" ? "closed" : local.operation ?? "closed" }, {
        timezone: ctx.timezone,
        campaignStart: ctx.campaign.periodStart,
        campaignEnd: ctx.campaign.periodEnd,
        today: ctx.today,
        allowedLocationIds: ctx.locations.map((l) => l.id),
        allowedPhoneSystemIds: ctx.phoneSystems.map((p) => p.id),
      }).issues.filter((i) => i.step === 2 && !i.path.startsWith("periods.")),
    [local, ctx],
  );
  const issueFor = (path: string) => (showIssues ? (issues.find((i) => i.path === path)?.message ?? null) : null);

  function save() {
    if (issues.length) {
      setShowIssues(true);
      return;
    }
    onSave(pickCallFields(local));
  }

  return (
    <Modal
      isOpen
      onOpenChange={(o) => !o && onClose()}
      size="lg"
      title="Incoming calls"
      description="What callers experience while you're closed."
      footer={() => (
        <>
          <Button variant="ghost" onPress={onClose}>
            Cancel
          </Button>
          <Button variant="primary" onPress={save}>
            Save
          </Button>
        </>
      )}
    >
      <CallsEditor draft={local} setDraft={(u) => setLocal(u)} issueFor={issueFor} />
    </Modal>
  );
}
