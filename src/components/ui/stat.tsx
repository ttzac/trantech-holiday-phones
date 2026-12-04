import type { ReactNode } from "react";
import { cx } from "@/utils/cx";
import { LinkButton } from "./link-button";

/** One headline number with its label. Pass `href` to make the label a link. */
export function Stat({ label, value, href, hint, className }: { label: string; value: ReactNode; href?: string; hint?: string; className?: string }) {
  return (
    <div className={cx("flex flex-col gap-2 p-5", className)}>
      {href ? (
        <LinkButton href={href} tone="gray" size="md" className="self-start">
          {label}
        </LinkButton>
      ) : (
        <span className="text-base text-fg-secondary">{label}</span>
      )}
      <span className="text-metric text-fg">{value}</span>
      {hint && <span className="text-sm text-fg-muted">{hint}</span>}
    </div>
  );
}
