"use client";

import { useMemo, useState } from "react";
import { GreetingEditor, useGreetingTemplateSync, type GreetingAudioConfig, type GreetingCtx } from "@/components/shared/arrangement-editors/greeting-editor";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { validateForSubmit, type Draft } from "@/lib/portal/schema";
import { portalAudioUrl } from "../greeting-audio";
import type { FlowCtx } from "../types";

export const PORTAL_AUDIO: GreetingAudioConfig = { urlFor: portalAudioUrl, upload: { endpoint: "/api/portal/greeting-audio", removeEndpoint: "/api/portal/greeting-audio/remove" } };

export function greetingCtxOf(ctx: FlowCtx): GreetingCtx {
  return {
    businessName: ctx.businessName,
    timezone: ctx.timezone,
    holidayName: ctx.campaign.holidayPhrase || ctx.campaign.name,
    defaultTemplateId: ctx.campaign.defaultTemplateId,
    templates: ctx.templates,
    previousGreeting: ctx.previousGreeting,
    tradingHours: ctx.tradingHours,
    holidays: ctx.holidays,
  };
}

const GREETING_FIELDS = ["greetingMode", "greetingText", "greetingEdited", "templateId", "greetingAudio"] as const;

export function pickGreetingFields(from: Draft): Partial<Draft> {
  const out: Record<string, unknown> = {};
  for (const k of GREETING_FIELDS) out[k] = from[k];
  return out as Partial<Draft>;
}

/** The greeting (wording, or recorded/uploaded audio) in a focused dialog. Save applies a local copy; Cancel discards it. */
export function GreetingDialog({ draft, ctx, gctx, onSave, onClose }: { draft: Draft; ctx: FlowCtx; gctx: GreetingCtx; onSave: (patch: Partial<Draft>) => void; onClose: () => void }) {
  const [local, setLocal] = useState(draft);
  const [showIssues, setShowIssues] = useState(false);
  useGreetingTemplateSync(local, (u) => setLocal(u), gctx);
  const issues = useMemo(
    () =>
      validateForSubmit({ ...local, operation: local.operation === "normal" ? "closed" : local.operation ?? "closed" }, {
        timezone: ctx.timezone,
        campaignStart: ctx.campaign.periodStart,
        campaignEnd: ctx.campaign.periodEnd,
        today: ctx.today,
        allowedLocationIds: ctx.locations.map((l) => l.id),
        allowedPhoneSystemIds: ctx.phoneSystems.map((p) => p.id),
      }).issues.filter((i) => i.step === 3),
    [local, ctx],
  );
  const issueFor = (path: string) => (showIssues ? (issues.find((i) => i.path === path)?.message ?? null) : null);

  function save() {
    if (issues.length) {
      setShowIssues(true);
      return;
    }
    onSave(pickGreetingFields(local));
  }

  return (
    <Modal
      isOpen
      onOpenChange={(o) => !o && onClose()}
      size="lg"
      title="Greeting"
      description="What callers hear while you're closed."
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
      <GreetingEditor draft={local} setDraft={(u) => setLocal(u)} ctx={gctx} issueFor={issueFor} audio={PORTAL_AUDIO} />
    </Modal>
  );
}
