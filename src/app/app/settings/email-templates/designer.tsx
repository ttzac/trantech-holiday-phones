"use client";

import { AlertTriangle, CheckCircle2, Eye, Mail, RotateCcw, Save } from "lucide-react";
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Select } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { fillTemplate, sampleValues, validateTemplate, type TemplateSpec } from "@/lib/email/custom";
import { cx } from "@/utils/cx";
import { resetEmailTemplate, saveEmailTemplate } from "./actions";
import { CodeEditor, type CodeEditorHandle } from "./code-editor";

const FIXED_VARIABLES = ["baseUrl", "logoUrl", "link", "linkNormal", "linkChange"];

export type DesignerTemplate = {
  spec: TemplateSpec;
  /** The built-in design written as an editable template. */
  defaultHtml: string;
  /** The saved custom design, if any. */
  custom: { subject: string; html: string; enabled: boolean; updatedAt: string; updatedBy: string | null } | null;
  versions: { id: string; subject: string; html: string; createdAt: string; savedBy: string | null }[];
};

type Draft = { subject: string; html: string; enabled: boolean };

function initialDraft(t: DesignerTemplate): Draft {
  return t.custom ? { subject: t.custom.subject, html: t.custom.html, enabled: t.custom.enabled } : { subject: t.spec.defaultSubject, html: t.defaultHtml, enabled: true };
}

function aiPrompt(t: DesignerTemplate, html: string) {
  const vars = t.spec.variables.map((v) => `  {{${v.key}}}  –  ${v.label}`).join("\n");
  return `I want you to redesign an HTML email. It is the "${t.spec.label}" email sent by TranTech Computers. ${t.spec.description}

WHAT I WANT CHANGED:
<<< describe it here, e.g. "make it warmer and friendlier, add a festive feel, keep it short" >>>

STRICT RULES (the email stops working if these are broken):
1. Reply with ONE complete HTML document only, inside a single code block. No explanation.
2. Build it for email clients: table-based layout, INLINE styles only, max width 600px, system fonts, no JavaScript, no external CSS or fonts, no <form>, <iframe> or <link> tags.
3. Keep the placeholders exactly as written, including the double curly braces. Do not rename or invent any. These are the only ones available:
${vars}
4. {{#if name}} … {{/if}} shows its content only when that value is not empty. Keep those blocks, and you may add more of them with the names above.
5. Every button must keep its link placeholder as the href, and the email must still make sense when optional values are empty.
6. Images: only {{logoUrl}} is available. Do not add other image URLs.
7. Keep a plain, readable layout on mobile.

CURRENT HTML:
\`\`\`html
${html}
\`\`\``;
}

function fmt(iso: string) {
  return new Intl.DateTimeFormat("en-AU", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }).format(new Date(iso));
}

export function TemplateDesigner({ templates, baseUrl }: { templates: DesignerTemplate[]; baseUrl: string }) {
  const [activeKind, setActiveKind] = useState(templates[0]!.spec.kind);
  const [drafts, setDrafts] = useState<Record<string, Draft>>(() => Object.fromEntries(templates.map((t) => [t.spec.kind, initialDraft(t)])));
  // What is stored right now, to tell whether there are unsaved changes.
  const [baseline, setBaseline] = useState<Record<string, Draft | null>>(() => Object.fromEntries(templates.map((t) => [t.spec.kind, t.custom ? { subject: t.custom.subject, html: t.custom.html, enabled: t.custom.enabled } : null])));
  // Values the preview uses for each variable, editable per email. Starts from the built-in samples.
  const [overrides, setOverrides] = useState<Record<string, Record<string, string>>>({});
  const [device, setDevice] = useState("desktop");
  const [notice, setNotice] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const [pending, startTransition] = useTransition();
  const origin = useSyncExternalStore(
    () => () => {},
    () => window.location.origin,
    () => baseUrl,
  );
  const editor = useRef<CodeEditorHandle | null>(null);

  const template = templates.find((t) => t.spec.kind === activeKind)!;
  const draft = drafts[activeKind]!;
  const saved = baseline[activeKind] ?? null;
  const isCustom = saved !== null;
  const dirty = saved ? saved.subject !== draft.subject || saved.html !== draft.html || saved.enabled !== draft.enabled : draft.html !== template.defaultHtml || draft.subject !== template.spec.defaultSubject;
  const anyDirty = templates.some((t) => {
    const d = drafts[t.spec.kind]!;
    const b = baseline[t.spec.kind];
    return b ? b.subject !== d.subject || b.html !== d.html || b.enabled !== d.enabled : d.html !== t.defaultHtml || d.subject !== t.spec.defaultSubject;
  });

  useEffect(() => {
    if (!anyDirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [anyDirty]);

  const setDraft = useCallback(
    (patch: Partial<Draft>) => {
      setNotice(null);
      setDrafts((d) => ({ ...d, [activeKind]: { ...d[activeKind]!, ...patch } }));
    },
    [activeKind],
  );

  const problems = useMemo(() => validateTemplate(activeKind, draft.subject, draft.html), [activeKind, draft.subject, draft.html]);
  const deferredHtml = useDeferredValue(draft.html);
  // The preview frame is sandboxed (no origin), so the page's image policy would block the logo by URL. Inline it for the preview only.
  const [logo, setLogo] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    fetch("/brand/trantech-logo.png")
      .then((r) => (r.ok ? r.blob() : Promise.reject(new Error("logo"))))
      .then(
        (b) =>
          new Promise<string>((resolve, reject) => {
            const fr = new FileReader();
            fr.onload = () => resolve(String(fr.result));
            fr.onerror = reject;
            fr.readAsDataURL(b);
          }),
      )
      .then((url) => live && setLogo(url))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);
  const kindOverrides = overrides[activeKind];
  const values = useMemo<Record<string, string>>(() => ({ ...sampleValues(template.spec, origin), ...(logo ? { logoUrl: logo } : {}), ...kindOverrides }), [template.spec, origin, logo, kindOverrides]);
  const baseSamples = useMemo(() => sampleValues(template.spec, origin), [template.spec, origin]);
  const previewHtml = useMemo(() => fillTemplate(deferredHtml, values), [deferredHtml, values]);
  const previewSubject = useMemo(() => fillTemplate(draft.subject, values).replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/&quot;/g, '"'), [draft.subject, values]);
  const prompt = useMemo(() => aiPrompt(template, draft.html), [template, draft.html]);

  function save() {
    startTransition(async () => {
      const r = await saveEmailTemplate({ kind: activeKind, ...draft });
      if (r.ok) {
        setBaseline((b) => ({ ...b, [activeKind]: { ...draft } }));
        setNotice({ tone: "success", text: r.message });
      } else setNotice({ tone: "error", text: r.error });
    });
  }

  function reset() {
    if (isCustom && !window.confirm("Go back to the built-in design for this email? Your custom version and its history will be deleted.")) return;
    startTransition(async () => {
      if (isCustom) {
        const r = await resetEmailTemplate(activeKind);
        if (!r.ok) return setNotice({ tone: "error", text: r.error });
        setBaseline((b) => ({ ...b, [activeKind]: null }));
        setNotice({ tone: "success", text: r.message });
      }
      setDrafts((d) => ({ ...d, [activeKind]: { subject: template.spec.defaultSubject, html: template.defaultHtml, enabled: true } }));
    });
  }

  const statusOf = (t: DesignerTemplate) => {
    const b = baseline[t.spec.kind];
    if (!b) return { label: "Built-in", tone: "neutral" as const };
    return b.enabled ? { label: "Custom", tone: "success" as const } : { label: "Off", tone: "warning" as const };
  };

  const [panel, setPanel] = useState("variables");
  const [previewOpen, setPreviewOpen] = useState(false);
  const paneHeight = "h-[560px] xl:h-[calc(100dvh-10.5rem)] xl:min-h-[520px]";
  const options = templates.map((t) => {
    const s = statusOf(t);
    const d = drafts[t.spec.kind]!;
    const b = baseline[t.spec.kind];
    const changed = b ? b.subject !== d.subject || b.html !== d.html || b.enabled !== d.enabled : d.html !== t.defaultHtml || d.subject !== t.spec.defaultSubject;
    return { value: t.spec.kind, label: `${t.spec.label}${s.label === "Built-in" ? "" : ` · ${s.label}`}${changed ? " · unsaved" : ""}` };
  });

  return (
    <div className="flex min-w-0 flex-col gap-3">
      {/* One toolbar: pick the email, edit the subject, act. */}
      <div className="flex flex-wrap items-center gap-2">
        <Select
          aria-label="Email to design"
          size="sm"
          className="w-[250px]"
          options={options}
          value={activeKind}
          onChange={(k) => {
            setActiveKind(k as typeof activeKind);
            setNotice(null);
          }}
        />
        <Input aria-label="Subject line" placeholder="Subject line (variables work here too)" icon={<Mail aria-hidden />} value={draft.subject} onChange={(subject) => setDraft({ subject })} maxLength={300} className="min-w-[240px] flex-1" />
        <Switch isSelected={draft.enabled} onChange={(enabled) => setDraft({ enabled })} aria-label="Send this custom design instead of the built-in email">
          Use this design
        </Switch>
        <span aria-hidden className="mx-1 hidden h-5 w-px bg-line md:block" />
        <Button size="sm" leadingIcon={<Eye aria-hidden />} onPress={() => setPreviewOpen(true)}>
          Preview
        </Button>
        <CopyButton text={prompt} label="ChatGPT prompt" copiedLabel="Prompt copied" size="sm" />
        <Button size="sm" variant="ghost" iconOnly aria-label={isCustom ? "Go back to the built-in design" : "Discard edits"} leadingIcon={<RotateCcw aria-hidden />} onPress={reset} isDisabled={pending || (!isCustom && !dirty)} />
        <Button size="sm" variant="primary" leadingIcon={<Save aria-hidden />} onPress={save} isPending={pending} isDisabled={pending || problems.length > 0 || (!dirty && isCustom)}>
          {dirty ? "Save changes" : "Saved"}
        </Button>
      </div>

      {notice && <Alert size="sm" tone={notice.tone} title={notice.text} />}

      <div className="grid min-w-0 gap-3 xl:grid-cols-[minmax(0,1fr)_320px]">
        <section aria-label="Template code" className={cx("flex min-w-0 flex-col overflow-hidden rounded-[12px] border border-line-strong bg-inverse", paneHeight)}>
          <div className="flex h-10 shrink-0 items-center justify-between gap-3 border-b border-white/10 px-3 text-sm text-fg-disabled">
            <span className="font-medium">{template.spec.label} · HTML</span>
            <span className="flex items-center gap-3">
              {problems.length === 0 ? (
                <span className="flex items-center gap-1.5 text-success">
                  <CheckCircle2 className="size-4" aria-hidden /> Checks passed
                </span>
              ) : (
                <span className="flex items-center gap-1.5 text-warning">
                  <AlertTriangle className="size-4" aria-hidden /> {problems.length} to fix
                </span>
              )}
              <span className="tabular">{draft.html.length.toLocaleString("en-AU")} chars</span>
            </span>
          </div>
          {problems.length > 0 && (
            <ul role="alert" className="shrink-0 list-disc border-b border-white/10 bg-error-soft py-2 pl-8 pr-3 text-sm text-error-text">
              {problems.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          )}
          <CodeEditor label="Email HTML" value={draft.html} onChange={(html) => setDraft({ html })} onReady={(h) => (editor.current = h)} className="min-h-0 flex-1 rounded-none border-0" />
        </section>

        <aside aria-label="Variables, versions and help" className={cx("flex min-w-0 flex-col overflow-hidden rounded-[12px] border border-line bg-surface", "h-[440px] xl:h-[calc(100dvh-10.5rem)] xl:min-h-[520px]")}>
          <div className="shrink-0 border-b border-line px-3 py-2.5">
            <SegmentedControl
              aria-label="Side panel"
              size="sm"
              value={panel}
              onChange={setPanel}
              className="w-full [&>*]:flex-1"
              options={[
                { id: "variables", label: "Variables" },
                { id: "versions", label: "Versions" },
                { id: "help", label: "Help" },
              ]}
            />
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto p-3">
            {panel === "variables" && (
              <div className="flex flex-col gap-3">
                <p className="text-sm text-fg-secondary">
                  Click a name to insert it at your cursor. Type in a box to try the preview with other data (never sent). Hide optional parts with <code className="font-mono text-fg">{"{{#if name}}…{{/if}}"}</code>.
                </p>
                {kindOverrides && Object.keys(kindOverrides).length > 0 && (
                  <Button size="2xs" variant="ghost" className="self-start" onPress={() => setOverrides((o) => ({ ...o, [activeKind]: {} }))}>
                    Reset preview values
                  </Button>
                )}
                <ul className="flex flex-col divide-y divide-line-subtle">
                  {template.spec.variables.map((v) => {
                    const editable = !FIXED_VARIABLES.includes(v.key);
                    const current = kindOverrides?.[v.key] ?? baseSamples[v.key] ?? "";
                    return (
                      <li key={v.key} className="flex flex-col gap-1 py-2.5 first:pt-0">
                        <button
                          type="button"
                          title={v.label}
                          onClick={() => editor.current?.insertAtCursor(`{{${v.key}}}`)}
                          className="self-start rounded-md bg-accent-soft px-2 py-0.5 font-mono text-sm text-accent-text outline-none hover:bg-accent-soft-border focus-visible:ring-3 focus-visible:ring-accent/25"
                        >
                          {`{{${v.key}}}`}
                        </button>
                        <span className="text-sm text-fg-secondary">{v.label}</span>
                        {editable && (
                          <input
                            aria-label={`Preview value for ${v.key}`}
                            value={current}
                            onChange={(e) => setOverrides((o) => ({ ...o, [activeKind]: { ...o[activeKind], [v.key]: e.target.value } }))}
                            className="h-8 min-w-0 rounded-md border border-line-strong bg-surface px-2.5 text-sm text-fg outline-none focus:border-accent focus:ring-3 focus:ring-accent/25"
                          />
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}

            {panel === "versions" && (
              <div className="flex flex-col gap-2">
                {template.versions.length === 0 ? (
                  <p className="text-sm text-fg-secondary">Nothing saved yet. Every save is kept here so a bad paste is never final.</p>
                ) : (
                  <ul className="flex flex-col divide-y divide-line-subtle">
                    {template.versions.map((v, i) => (
                      <li key={v.id} className="flex items-center justify-between gap-3 py-2">
                        <span className="text-sm text-fg-secondary">
                          <span className="text-fg">{fmt(v.createdAt)}</span>
                          {v.savedBy ? ` · ${v.savedBy}` : ""}
                          {i === 0 && " · latest"}
                        </span>
                        <Button size="2xs" variant="ghost" onPress={() => setDraft({ html: v.html, subject: v.subject })}>
                          Load
                        </Button>
                      </li>
                    ))}
                  </ul>
                )}
                <p className="text-sm text-fg-muted">“Load” puts a version in the editor. It isn&apos;t live until you save.</p>
              </div>
            )}

            {panel === "help" && (
              <div className="flex flex-col gap-3 text-sm text-fg-secondary">
                <p>
                  <span className="font-medium text-fg">{template.spec.label}:</span> {template.spec.description} {template.spec.when}
                </p>
                <ol className="flex list-decimal flex-col gap-1.5 pl-5">
                  <li>Click “ChatGPT prompt”. It contains the current HTML and the rules.</li>
                  <li>Paste it into ChatGPT and replace the line in &lt;&lt;&lt; &gt;&gt;&gt; with what you want changed.</li>
                  <li>Paste the HTML it returns over the code here, then check the preview.</li>
                  <li>Fix anything the checks flag, then save.</li>
                </ol>
                <p className="text-fg-muted">
                  {isCustom ? (draft.enabled ? "This design is live." : "Saved but switched off: the built-in email is still sent.") : "You're editing the built-in design. Nothing changes until you save."} Staff and helpdesk emails always keep the built-in design.
                </p>
              </div>
            )}
          </div>
        </aside>
      </div>

      <Modal title={`${template.spec.label} preview`} description={previewSubject || template.spec.defaultSubject} size="xl" isOpen={previewOpen} onOpenChange={setPreviewOpen}>
        <div className="flex h-[calc(92vh-9rem)] min-h-[360px] flex-col gap-3">
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm text-fg-muted">Sample data. Change it in the Variables panel.</p>
            <SegmentedControl
              aria-label="Preview size"
              size="sm"
              value={device}
              onChange={setDevice}
              options={[
                { id: "desktop", label: "Desktop" },
                { id: "mobile", label: "Mobile" },
              ]}
            />
          </div>
          <div className="flex min-h-0 flex-1 justify-center overflow-auto rounded-[10px] bg-muted p-4">
            {/* sandbox="" means no scripts, no forms, no top navigation: a pasted template can't do anything but display. */}
            <iframe
              title={`Preview of the ${template.spec.label} email`}
              sandbox=""
              srcDoc={previewHtml}
              className={cx("h-full min-h-full rounded-[10px] border border-line bg-white shadow-sm transition-[width] duration-300", device === "mobile" ? "w-[375px] max-w-full" : "w-full max-w-[760px]")}
            />
          </div>
        </div>
      </Modal>
    </div>
  );
}
