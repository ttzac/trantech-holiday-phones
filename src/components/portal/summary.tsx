import type { ReactNode } from "react";
import { describePeriod } from "@/lib/portal/presets";
import { CALL_OPTION_LABELS, needsGreeting, type Draft } from "@/lib/portal/schema";
import { checkForwardingNumber } from "@/lib/phone";
import { timezoneLabel } from "@/lib/time";

type Ctx = {
  timezone: string;
  locations: { id: string; name: string }[];
  phoneSystems: { id: string; name: string; phoneNumbers: string[] }[];
};

const OPERATION_LABEL: Record<string, string> = {
  normal: "Operating as normal — no phone changes needed",
  closed: "Closed",
  reduced: "Open with reduced hours",
  custom: "A mix of closures and reduced hours",
};

function Section({ title, onEdit, children }: { title: string; onEdit?: () => void; children: ReactNode }) {
  return (
    <section className="border-t border-line py-5 first:border-t-0 first:pt-0">
      <div className="mb-2 flex items-center justify-between gap-4">
        <h3 className="text-[13px] font-medium text-muted">{title}</h3>
        {onEdit && (
          <button type="button" onClick={onEdit} className="link text-[13px]">
            Edit<span className="sr-only"> {title.toLowerCase()}</span>
          </button>
        )}
      </div>
      <div className="text-[15px] leading-relaxed text-ink">{children}</div>
    </section>
  );
}

/** The exact arrangement a client is asking for. Used on review, confirmation and status screens. */
export function RequestSummary({ draft, ctx, onEdit }: { draft: Draft; ctx: Ctx; onEdit?: (step: 1 | 2 | 3 | 4) => void }) {
  const edit = (s: 1 | 2 | 3 | 4) => (onEdit ? () => onEdit(s) : undefined);
  const changing = draft.operation && draft.operation !== "normal";
  const scopeNames =
    draft.scope.mode === "selected"
      ? [
          ...ctx.locations.filter((l) => draft.scope.locationIds.includes(l.id)).map((l) => l.name),
          ...ctx.phoneSystems.filter((p) => draft.scope.phoneSystemIds.includes(p.id)).map((p) => p.name),
        ]
      : [];
  const forward = draft.callOption === "forward" ? checkForwardingNumber(draft.forwardNumber) : null;

  return (
    <div>
      <Section title="Opening hours" onEdit={edit(1)}>
        <p className="font-medium">{draft.operation ? OPERATION_LABEL[draft.operation] : "Not answered yet"}</p>
        {changing && draft.periods.length > 0 && (
          <ul className="mt-2 space-y-1.5">
            {draft.periods.map((p) => (
              <li key={p.id} className="flex gap-2">
                <span aria-hidden className="mt-[9px] size-1 shrink-0 rounded-full bg-subtle" />
                <span>
                  {p.label && <span className="font-medium">{p.label}: </span>}
                  {describePeriod(p, ctx.timezone)}
                </span>
              </li>
            ))}
          </ul>
        )}
        {changing && draft.customHours.trim() && <p className="mt-2 whitespace-pre-line text-ink-2">{draft.customHours}</p>}
        {changing && <p className="mt-2 text-[13px] text-muted">Times are {timezoneLabel(ctx.timezone)} time.</p>}
        {scopeNames.length > 0 && <p className="mt-2 text-[14px] text-ink-2">Applies to: {scopeNames.join(", ")}</p>}
      </Section>

      {changing && (
        <Section title="Incoming calls" onEdit={edit(2)}>
          <p className="font-medium">{draft.callOption ? CALL_OPTION_LABELS[draft.callOption] : "Not answered yet"}</p>
          {forward?.ok && (
            <p className="mt-1 text-ink-2">
              To {forward.display} <span className="text-muted">({forward.kind})</span>
            </p>
          )}
          {draft.callInstructions.trim() && <p className="mt-2 whitespace-pre-line text-ink-2">{draft.callInstructions}</p>}
          {draft.emergencyContact.trim() && <p className="mt-2 text-ink-2">Urgent contact: {draft.emergencyContact}</p>}
        </Section>
      )}

      {changing && needsGreeting(draft.callOption ?? undefined) && (
        <Section title="What callers will hear" onEdit={edit(3)}>
          {draft.greetingMode === "assist" ? (
            <p className="text-ink-2">TranTech will write the greeting for you and include it in our confirmation.</p>
          ) : (
            <blockquote className="whitespace-pre-line rounded-[var(--radius-card)] bg-sunken px-4 py-3 text-[15px] leading-relaxed text-ink">{draft.greetingText || "No greeting yet"}</blockquote>
          )}
        </Section>
      )}

      {(draft.contactName || draft.contactEmail || draft.notes) && (
        <Section title="Contact and notes" onEdit={edit(4)}>
          <p>
            {draft.contactName}
            {draft.contactEmail && <span className="text-ink-2"> · {draft.contactEmail}</span>}
            {draft.contactPhone && <span className="text-ink-2"> · {draft.contactPhone}</span>}
          </p>
          {draft.notes.trim() && <p className="mt-2 whitespace-pre-line text-ink-2">{draft.notes}</p>}
        </Section>
      )}
    </div>
  );
}
