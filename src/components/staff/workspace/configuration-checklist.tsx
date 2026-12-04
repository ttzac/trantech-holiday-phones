import { Check, Minus } from "lucide-react";
import { checklistAction } from "@/app/app/requests/actions";
import { Button } from "@/components/ui/button";
import { Panel } from "@/components/ui/panel";
import { formatInstant } from "@/lib/time";
import { cx } from "@/utils/cx";

type Item = { id: string; label: string; state: string; completedAt: Date | null; completedByName: string | null };

/** The technician's steps for this revision. Each button posts straight to `checklistAction` (assertStaff + audit). */
export function ConfigurationChecklist({ requestId, items, revision, timezone, editable }: { requestId: string; items: Item[]; revision: number | undefined; timezone: string; editable: boolean }) {
  const pending = items.filter((c) => c.state === "pending").length;
  return (
    <Panel title="Configuration checklist" description={`Revision ${revision} · ${pending === 0 ? "all done" : `${pending} to do`}`} flush>
      <ul className="divide-y divide-line-subtle">
        {items.map((c) => (
          <li key={c.id} className="flex items-start gap-3 px-5 py-3">
            <span
              aria-hidden
              className={cx(
                "mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full border transition-colors duration-200",
                c.state === "done" ? "border-success bg-success text-fg-inverse" : c.state === "not_applicable" ? "border-line-strong bg-muted text-fg-muted" : "border-line-strong bg-surface",
              )}
            >
              {c.state === "done" && <Check className="size-3" strokeWidth={2.5} />}
              {c.state === "not_applicable" && <Minus className="size-3" strokeWidth={2} />}
            </span>
            <div className="min-w-0 flex-1">
              <p className={cx("text-base", c.state === "not_applicable" ? "text-fg-muted line-through decoration-line-strong" : "text-fg")}>{c.label}</p>
              {c.completedAt && (
                <p className="text-sm text-fg-muted">
                  {c.state === "done" ? "Done" : "Not applicable"} · {c.completedByName ?? "System"} · {formatInstant(c.completedAt, timezone)}
                </p>
              )}
              {editable && (
                <form action={checklistAction} className="mt-2 flex gap-1">
                  <input type="hidden" name="id" value={requestId} />
                  <input type="hidden" name="itemId" value={c.id} />
                  {c.state !== "done" && (
                    <Button type="submit" name="state" value="done" size="2xs">
                      Done
                    </Button>
                  )}
                  {c.state !== "not_applicable" && (
                    <Button type="submit" name="state" value="not_applicable" variant="ghost" size="2xs">
                      N/A
                    </Button>
                  )}
                  {c.state !== "pending" && (
                    <Button type="submit" name="state" value="pending" variant="ghost" size="2xs">
                      Undo
                    </Button>
                  )}
                </form>
              )}
            </div>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
