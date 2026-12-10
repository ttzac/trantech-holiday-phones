"use client";

import { AlertTriangle, Braces, CheckCircle2, History, Monitor, RotateCcw, Save, Smartphone, Sparkles } from "lucide-react";
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import { Input } from "@/components/ui/input";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Switch } from "@/components/ui/switch";
import { fillTemplate, sampleValues, validateTemplate, type TemplateSpec } from "@/lib/email/custom";
import { cx } from "@/utils/cx";
import { resetEmailTemplate, saveEmailTemplate } from "./actions";
import { CodeEditor, type CodeEditorHandle } from "./code-editor";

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
  const values = useMemo<Record<string, string>>(() => ({ ...sampleValues(template.spec, origin), ...(logo ? { logoUrl: logo } : {}) }), [template.spec, origin, logo]);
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

  return (
    <div className="grid gap-5 lg:grid-cols-[240px_minmax(0,1fr)]">
      {/* Email list */}
      <nav aria-label="Emails" className="flex gap-2 overflow-x-auto lg:flex-col lg:overflow-visible">
        {templates.map((t) => {
          const active = t.spec.kind === activeKind;
          const s = statusOf(t);
          const d = drafts[t.spec.kind]!;
          const b = baseline[t.spec.kind];
          const changed = b ? b.subject !== d.subject || b.html !== d.html || b.enabled !== d.enabled : d.html !== t.defaultHtml || d.subject !== t.spec.defaultSubject;
          return (
            <button
              key={t.spec.kind}
              type="button"
              aria-current={active ? "true" : undefined}
              onClick={() => {
                setActiveKind(t.spec.kind);
                setNotice(null);
              }}
              className={cx(
                "flex shrink-0 flex-col items-start gap-1 rounded-[12px] border px-3.5 py-3 text-left outline-none transition-colors focus-visible:ring-3 focus-visible:ring-accent/25 lg:w-full",
                active ? "border-accent-soft-border bg-accent-soft" : "border-line bg-surface hover:bg-subtle",
              )}
            >
              <span className="flex w-full items-center justify-between gap-2">
                <span className={cx("text-base font-medium", active ? "text-accent-text" : "text-fg")}>{t.spec.label}</span>
                <span className="flex items-center gap-1.5">
                  {changed && <span className="size-2 rounded-full bg-warning" title="Unsaved changes" />}
                  <Badge tone={s.tone}>{s.label}</Badge>
                </span>
              </span>
              <span className="hidden text-sm text-fg-secondary lg:block">{t.spec.description}</span>
            </button>
          );
        })}
        <p className="hidden px-1 pt-2 text-sm text-fg-muted lg:block">Staff and helpdesk emails always use the built-in design.</p>
      </nav>

      {/* Workspace */}
      <div className="flex min-w-0 flex-col gap-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-fg">{template.spec.label}</h2>
            <p className="text-base text-fg-secondary">{template.spec.when}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Switch isSelected={draft.enabled} onChange={(enabled) => setDraft({ enabled })} aria-label="Send this custom design">
              Send this design
            </Switch>
            <CopyButton text={prompt} label="Copy prompt for ChatGPT" copiedLabel="Prompt copied" size="sm" />
            <Button size="sm" variant="ghost" leadingIcon={<RotateCcw aria-hidden />} onPress={reset} isDisabled={pending || (!isCustom && !dirty)}>
              {isCustom ? "Back to built-in" : "Discard edits"}
            </Button>
            <Button size="sm" variant="primary" leadingIcon={<Save aria-hidden />} onPress={save} isPending={pending} isDisabled={pending || problems.length > 0 || (!dirty && isCustom)}>
              {isCustom ? "Save changes" : "Save custom design"}
            </Button>
          </div>
        </div>

        {notice && <Alert size="sm" tone={notice.tone} title={notice.text} />}

        {!isCustom && (
          <Alert tone="info" title="You're looking at the built-in design.">
            Edit it directly, or click “Copy prompt for ChatGPT”, ask for the look you want, paste the new HTML below and save. Until you save, nothing changes.
          </Alert>
        )}
        {isCustom && !draft.enabled && (
          <Alert tone="warning" title="This design is saved but switched off.">
            The built-in email is still being sent. Turn on “Send this design” and save to use it.
          </Alert>
        )}

        <Input label="Subject line" value={draft.subject} onChange={(subject) => setDraft({ subject })} description="Variables work here too. Leave it empty to keep the standard subject." maxLength={300} />

        <div className="grid gap-4 xl:grid-cols-2">
          {/* Code */}
          <section aria-label="Template code" className="flex min-w-0 flex-col gap-2">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-medium text-fg">HTML</h3>
              <span className="tabular text-sm text-fg-muted">{draft.html.length.toLocaleString("en-AU")} characters</span>
            </div>
            <CodeEditor label="Email HTML" value={draft.html} onChange={(html) => setDraft({ html })} onReady={(h) => (editor.current = h)} className="h-[620px]" />
          </section>

          {/* Preview */}
          <section aria-label="Preview" className="flex min-w-0 flex-col gap-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-base font-medium text-fg">Live preview</h3>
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
            <div className="flex h-[620px] min-w-0 flex-col overflow-hidden rounded-[10px] border border-line-strong bg-muted">
              <div className="flex items-center gap-2 border-b border-line bg-surface px-3 py-2.5">
                {device === "mobile" ? <Smartphone className="size-4 shrink-0 text-fg-muted" aria-hidden /> : <Monitor className="size-4 shrink-0 text-fg-muted" aria-hidden />}
                <div className="min-w-0 text-sm">
                  <div className="truncate font-medium text-fg">{previewSubject || template.spec.defaultSubject}</div>
                  <div className="truncate text-fg-muted">
                    {values.companyName} · to {values.contactName ? `${values.contactName}` : "the client"} · sample data
                  </div>
                </div>
              </div>
              <div className="flex min-h-0 flex-1 justify-center overflow-auto p-3">
                {/* sandbox="" means no scripts, no forms, no top navigation: a pasted template can't do anything but display. */}
                <iframe
                  title={`Preview of the ${template.spec.label} email`}
                  sandbox=""
                  srcDoc={previewHtml}
                  className={cx("h-full min-h-full rounded-[10px] border border-line bg-white shadow-sm transition-[width] duration-300", device === "mobile" ? "w-[375px] max-w-full" : "w-full")}
                />
              </div>
            </div>
          </section>
        </div>

        {/* Checks */}
        {problems.length > 0 ? (
          <Alert tone="error" title={problems.length === 1 ? "One thing to fix before you can save" : `${problems.length} things to fix before you can save`}>
            <ul className="mt-1 list-disc pl-5">
              {problems.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          </Alert>
        ) : (
          <p className="flex items-center gap-2 text-sm text-success-text">
            <CheckCircle2 className="size-4" aria-hidden /> Template checks passed: every variable is recognised{template.spec.requiresOneOf.length ? " and the link is in place" : ""}.
          </p>
        )}

        <div className="grid gap-4 xl:grid-cols-2">
          {/* Variables */}
          <section aria-label="Variables" className="rounded-[12px] border border-line bg-surface p-4">
            <h3 className="mb-1 flex items-center gap-2 text-base font-medium text-fg">
              <Braces className="size-4 text-fg-secondary" aria-hidden /> Variables
            </h3>
            <p className="mb-3 text-sm text-fg-secondary">
              Click one to put it where your cursor is. Wrap optional parts in <code className="font-mono text-fg">{"{{#if name}}…{{/if}}"}</code> so they vanish when empty.
            </p>
            <ul className="flex flex-col gap-1.5">
              {template.spec.variables.map((v) => (
                <li key={v.key} className="flex items-start gap-2">
                  <button
                    type="button"
                    onClick={() => editor.current?.insertAtCursor(`{{${v.key}}}`)}
                    className="shrink-0 rounded-md bg-accent-soft px-2 py-0.5 font-mono text-sm text-accent-text outline-none hover:bg-accent-soft-border focus-visible:ring-3 focus-visible:ring-accent/25"
                  >
                    {`{{${v.key}}}`}
                  </button>
                  <span className="pt-0.5 text-sm text-fg-secondary">{v.label}</span>
                </li>
              ))}
            </ul>
          </section>

          {/* How it works + history */}
          <div className="flex flex-col gap-4">
            <section aria-label="How to use ChatGPT" className="rounded-[12px] border border-line bg-surface p-4">
              <h3 className="mb-2 flex items-center gap-2 text-base font-medium text-fg">
                <Sparkles className="size-4 text-fg-secondary" aria-hidden /> Redesign it with ChatGPT
              </h3>
              <ol className="flex list-decimal flex-col gap-1 pl-5 text-sm text-fg-secondary">
                <li>Click “Copy prompt for ChatGPT”. It already contains the current HTML and the rules.</li>
                <li>Paste it into ChatGPT and replace the line in &lt;&lt;&lt; &gt;&gt;&gt; with what you want changed.</li>
                <li>Copy the HTML it gives back and paste it over the code here. The preview updates as you paste.</li>
                <li>Fix anything the checks flag, then save. You can restore any earlier version below.</li>
              </ol>
            </section>

            <section aria-label="Version history" className="rounded-[12px] border border-line bg-surface p-4">
              <h3 className="mb-2 flex items-center gap-2 text-base font-medium text-fg">
                <History className="size-4 text-fg-secondary" aria-hidden /> Saved versions
              </h3>
              {template.versions.length === 0 ? (
                <p className="text-sm text-fg-secondary">Nothing saved yet. Each save is kept here so a bad paste is never final.</p>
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
              {isCustom && saved && (
                <p className="mt-2 flex items-center gap-1.5 text-sm text-fg-muted">
                  <AlertTriangle className="size-3.5" aria-hidden /> “Load” puts a version in the editor. It isn&apos;t live until you save.
                </p>
              )}
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}
