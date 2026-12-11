"use client";

import { History, Mic, MessageSquareText, PenLine, Sparkles, Wand2 } from "lucide-react";
import { useEffect, useMemo } from "react";
import { GreetingAudioInput, type GreetingAudioEndpoints } from "@/app/portal/greeting-audio";
import { Alert } from "@/components/ui/alert";
import { ChoiceCard, ChoiceCardGroup } from "@/components/ui/choice-card";
import { LinkButton } from "@/components/ui/link-button";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { greetingVarsFromDraft, renderTemplate } from "@/lib/greeting";
import type { HolidayOption, TradingDay } from "@/lib/portal/presets";
import { callOptionsForDraft, needsGreeting, type Draft } from "@/lib/portal/schema";
import { Question } from "./question";

export type GreetingTemplate = { id: string; name: string; callOption: string; body: string; isDefault: boolean };
export type GreetingCtx = {
  businessName: string;
  timezone: string;
  holidayName: string;
  defaultTemplateId: string | null;
  templates: GreetingTemplate[];
  previousGreeting: { greetingText: string; campaignName: string } | null;
  tradingHours: TradingDay[];
  holidays: HolidayOption[];
};
export type GreetingAudioConfig = { urlFor: (id: string) => string; upload: { endpoint: string; removeEndpoint: string } };
type SetDraft = (u: (d: Draft) => Draft) => void;

/** The template that applies to the draft's call option, and its rendered text. */
export function useGreetingTemplate(draft: Draft, ctx: GreetingCtx) {
  const vars = useMemo(
    () => greetingVarsFromDraft(draft, { businessName: ctx.businessName, holidayName: ctx.holidayName, tradingHours: ctx.tradingHours, holidays: ctx.holidays }),
    [draft, ctx.businessName, ctx.holidayName, ctx.tradingHours, ctx.holidays],
  );
  const greetingOptions = [...new Set(callOptionsForDraft(draft).filter(needsGreeting))];
  const matchOption = greetingOptions.length === 1 ? greetingOptions[0] : undefined;
  const templatesForOption = useMemo(() => ctx.templates.filter((t) => t.callOption === matchOption || t.callOption === "any"), [ctx.templates, matchOption]);
  const activeTemplate = useMemo(() => {
    const chosen = templatesForOption.find((t) => t.id === draft.templateId);
    return chosen ?? templatesForOption.find((t) => t.id === ctx.defaultTemplateId) ?? templatesForOption.find((t) => t.isDefault) ?? templatesForOption[0] ?? null;
  }, [ctx.defaultTemplateId, draft.templateId, templatesForOption]);
  const renderedTemplate = activeTemplate ? renderTemplate(activeTemplate.body, vars) : "";
  return { vars, templatesForOption, activeTemplate, renderedTemplate };
}

/** The suggested wording for a draft, with no React: the same template and variables the editor uses. */
export function renderedGreeting(draft: Draft, ctx: GreetingCtx): string {
  const vars = greetingVarsFromDraft(draft, { businessName: ctx.businessName, holidayName: ctx.holidayName, tradingHours: ctx.tradingHours, holidays: ctx.holidays });
  const options = [...new Set(callOptionsForDraft(draft).filter(needsGreeting))];
  const match = options.length === 1 ? options[0] : undefined;
  const templates = ctx.templates.filter((t) => t.callOption === match || t.callOption === "any");
  const active = templates.find((t) => t.id === draft.templateId) ?? templates.find((t) => t.id === ctx.defaultTemplateId) ?? templates.find((t) => t.isDefault) ?? templates[0] ?? null;
  return active ? renderTemplate(active.body, vars) : "";
}

/**
 * Keeps the rendered template in draft.greetingText / templateId while the mode is "template" and the text has not been edited.
 * `setDraftSilent` should not itself trigger an autosave: the text is derived, and is saved with the user's next change.
 */
export function useGreetingTemplateSync(draft: Draft, setDraftSilent: SetDraft, ctx: GreetingCtx) {
  const { activeTemplate, renderedTemplate, templatesForOption, vars } = useGreetingTemplate(draft, ctx);
  useEffect(() => {
    if (draft.greetingMode !== "template" || draft.greetingEdited || !activeTemplate) return;
    if (draft.greetingText !== renderedTemplate || draft.templateId !== activeTemplate.id) {
      setDraftSilent((d) => ({ ...d, greetingText: renderedTemplate, templateId: activeTemplate.id }));
    }
  }, [draft.greetingMode, draft.greetingEdited, draft.greetingText, draft.templateId, renderedTemplate, activeTemplate, setDraftSilent]);
  return { vars, templatesForOption, activeTemplate, renderedTemplate };
}

/** The "Greeting" choices: recommended wording, own words, previous, audio, or TranTech-written. */
export function GreetingEditor({ draft, setDraft, ctx, issueFor, audio }: { draft: Draft; setDraft: SetDraft; ctx: GreetingCtx; issueFor: (p: string) => string | null; audio: GreetingAudioConfig }) {
  const { templatesForOption, activeTemplate, renderedTemplate } = useGreetingTemplate(draft, ctx);
  const templates = templatesForOption;
  const activeTemplateId = activeTemplate?.id ?? null;
  const endpoints: GreetingAudioEndpoints = { upload: audio.upload.endpoint, remove: audio.upload.removeEndpoint, urlFor: audio.urlFor };
  const words = draft.greetingText.trim().split(/\s+/).filter(Boolean).length;
  const seconds = Math.max(1, Math.round((words / 150) * 60));
  return (
    <div className="flex flex-col gap-section">
      <Question icon={<MessageSquareText aria-hidden />} title="What should callers hear?">
        {(labelledBy) => (
          <ChoiceCardGroup
            columns="lg-2"
            aria-labelledby={labelledBy}
            value={draft.greetingMode}
            onChange={(v) => {
              if (v === "template") setDraft((d) => ({ ...d, greetingMode: "template", greetingEdited: false }));
              else if (v === "custom") setDraft((d) => ({ ...d, greetingMode: "custom", greetingEdited: true }));
              else if (v === "previous") setDraft((d) => ({ ...d, greetingMode: "previous", greetingEdited: true, greetingText: ctx.previousGreeting!.greetingText }));
              else if (v === "assist") setDraft((d) => ({ ...d, greetingMode: "assist" }));
              else if (v === "audio") setDraft((d) => ({ ...d, greetingMode: "audio" }));
            }}
          >
            <ChoiceCard icon={<Sparkles aria-hidden />} value="template" title="Use our recommended wording" description="Filled in with your business name and dates." />
            <ChoiceCard icon={<PenLine aria-hidden />} value="custom" title="Write my own" />
            {ctx.previousGreeting && <ChoiceCard icon={<History aria-hidden />} value="previous" title="Reuse my last greeting" description={`From ${ctx.previousGreeting.campaignName}. You can edit it.`} />}
            <ChoiceCard icon={<Mic aria-hidden />} value="audio" title="Record or upload audio" description="Say it in your own voice, or send us a recording." />
            <ChoiceCard icon={<Wand2 aria-hidden />} value="assist" title="Ask TranTech to write it" description="We'll send you the wording with our confirmation." />
          </ChoiceCardGroup>
        )}
      </Question>

      {draft.greetingMode === "template" && templates.length > 1 && (
        <Select icon={<Sparkles aria-hidden />} label="Style" className="max-w-sm" value={activeTemplateId ?? ""} options={templates.map((t) => ({ value: t.id, label: t.name }))} onChange={(v) => setDraft((d) => ({ ...d, templateId: v, greetingEdited: false }))} />
      )}

      {draft.greetingMode === "audio" && (
        <GreetingAudioInput value={draft.greetingAudio} error={issueFor("greetingAudio")} endpoints={endpoints} onChange={(a) => setDraft((d) => ({ ...d, greetingAudio: a }))} />
      )}

      {draft.greetingMode !== "assist" && draft.greetingMode !== "audio" && (
        <div className="flex flex-col gap-3">
          <Textarea
            label="Greeting"
            className="max-w-[70ch]"
            rows={7}
            maxLength={1200}
            description={`About ${seconds} seconds when read aloud. Plain words work best — avoid web addresses.`}
            errorMessage={issueFor("greetingText") ?? undefined}
            value={draft.greetingText}
            onChange={(v) => setDraft((d) => ({ ...d, greetingText: v, greetingEdited: true, greetingMode: d.greetingMode === "template" ? "custom" : d.greetingMode }))}
          />
          {draft.greetingEdited && renderedTemplate && draft.greetingMode !== "previous" && (
            <LinkButton size="sm" className="self-start" onPress={() => setDraft((d) => ({ ...d, greetingMode: "template", greetingEdited: false }))}>
              Reset to recommended wording
            </LinkButton>
          )}
        </div>
      )}

      {draft.greetingMode !== "assist" && draft.greetingMode !== "audio" && draft.greetingText.includes("[") && (
        <Alert tone="warning" title="Some details are still blank (shown in [brackets]). Check your dates on step 1, or edit the greeting." />
      )}
    </div>
  );
}
