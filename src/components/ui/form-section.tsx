import type { ReactNode } from "react";
import { cx } from "@/utils/cx";
import { IconTile } from "./card";

/**
 * A titled group of form fields with a roomy grid. Use one per topic so long forms read as
 * short steps: icon + heading on the left, fields in a two-column grid (full width on phones).
 */
export function FormSection({ icon, title, description, children, className, columns = 2 }: { icon?: ReactNode; title: string; description?: string; children: ReactNode; className?: string; columns?: 1 | 2 }) {
  return (
    <section className={cx("flex flex-col gap-group", className)}>
      <header className="flex items-start gap-item">
        {icon && <IconTile tone="accent" className="size-9 [&_svg]:size-[18px]">{icon}</IconTile>}
        <div className="min-w-0">
          <h2 className="text-lg font-semibold text-fg">{title}</h2>
          {description && <p className="mt-related text-base text-fg-secondary">{description}</p>}
        </div>
      </header>
      <div className={cx("grid gap-x-group gap-y-group", columns === 2 && "sm:grid-cols-2")}>{children}</div>
    </section>
  );
}
