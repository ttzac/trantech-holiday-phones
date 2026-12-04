import { Check } from "lucide-react";
import { STEPS } from "@/lib/staff/workflow";
import { cx } from "@/utils/cx";

/** Review → Configure → Verify → Complete, driven by the real status. `step` is the current index (STEPS.length = all done). */
export function WorkflowStepper({ step, className }: { step: number; className?: string }) {
  if (step < 0) return null;
  const allDone = step >= STEPS.length;
  return (
    <>
      <p className={cx("text-sm text-fg-secondary md:hidden", className)}>
        {allDone ? "All steps done" : `Step ${step + 1} of ${STEPS.length} · ${STEPS[step]}`}
      </p>
      <ol aria-label="Progress" className={cx("hidden items-center gap-1.5 md:flex", className)}>
        {STEPS.map((label, i) => {
          const done = i < step;
          const current = i === step;
          return (
            <li key={label} aria-current={current ? "step" : undefined} className="flex items-center gap-1.5">
              <span className="flex items-center gap-1.5">
                <span
                  aria-hidden
                  className={cx(
                    "flex size-5 items-center justify-center rounded-full border text-xs font-semibold transition-colors duration-200",
                    done && "border-success bg-success text-fg-inverse",
                    current && "border-accent bg-accent text-fg-inverse",
                    !done && !current && "border-line-strong bg-surface text-fg-muted",
                  )}
                >
                  {done ? <Check className="size-3" strokeWidth={3} /> : i + 1}
                </span>
                <span className={cx("text-sm", current ? "font-medium text-fg" : done ? "text-fg-secondary" : "text-fg-muted")}>
                  {label}
                  <span className="sr-only">{done ? " (done)" : current ? " (current)" : ""}</span>
                </span>
              </span>
              {i < STEPS.length - 1 && <span aria-hidden className={cx("mx-1 h-px w-5 transition-colors duration-200", done ? "bg-success" : "bg-line-strong")} />}
            </li>
          );
        })}
      </ol>
    </>
  );
}
