"use client";

import { useId, type ReactNode } from "react";

/** A question heading that labels the choice group or fieldset beneath it. */
export function Question({ title, hint, error, icon, children }: { title: string; hint?: string; error?: string | null; icon?: ReactNode; children: (labelledBy: string) => ReactNode }) {
  const id = useId();
  return (
    <section className="flex flex-col gap-4">
      <div className="flex items-start gap-3">
        {icon && <span aria-hidden className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-accent-soft text-accent-text [&_svg]:size-[18px]">{icon}</span>}
        <div>
          <h2 id={id} className="text-xl font-semibold text-fg">
            {title}
          </h2>
          {hint && <p className="mt-1 max-w-[70ch] text-base text-fg-secondary">{hint}</p>}
        </div>
      </div>
      {children(id)}
      {error && <p className="text-sm font-medium text-error-text">{error}</p>}
    </section>
  );
}
