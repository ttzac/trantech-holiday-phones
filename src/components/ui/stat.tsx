import { ArrowUpRight } from "lucide-react";
import type { ReactNode } from "react";
import { cx } from "@/utils/cx";
import { LinkButton } from "./link-button";

/** One headline number with its label. Pass `href` to make the whole stat a link, `icon` for a leading glyph. */
export function Stat({ label, value, href, hint, icon, className }: { label: string; value: ReactNode; href?: string; hint?: ReactNode; icon?: ReactNode; className?: string }) {
  return (
    <div className={cx("group relative flex flex-col gap-2 p-5", href && "transition-colors hover:bg-subtle", className)}>
      {icon && (
        <div className="mb-item flex items-center justify-between">
          <span className="inline-flex size-9 items-center justify-center rounded-full bg-subtle text-fg-secondary transition-colors group-hover:bg-surface [&_svg]:size-4.5">{icon}</span>
          {href && <ArrowUpRight aria-hidden className="size-4 text-fg-disabled transition-colors group-hover:text-fg" />}
        </div>
      )}
      <span className="text-metric text-fg">{value}</span>
      {href ? (
        <LinkButton href={href} tone="gray" size="md" className="self-start after:absolute after:inset-0 after:rounded-[inherit]">
          {label}
        </LinkButton>
      ) : (
        <span className="text-base font-medium text-fg-secondary">{label}</span>
      )}
      {hint && <span className="text-sm text-fg-muted">{hint}</span>}
    </div>
  );
}
