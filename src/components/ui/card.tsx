import type { ReactNode } from "react";
import { cx } from "@/utils/cx";

/**
 * Workspace cards are a single white surface: one border, no shadow. The header is set apart
 * from the body by space; a divider appears only when the body is flush (tables, lists).
 * (No card inside a card; nested groups are separated by space, not another border.)
 */
export function Card({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <section className={cx("flex flex-col overflow-hidden rounded-lg border border-line bg-surface", className)}>
      {children}
    </section>
  );
}

export interface CardHeaderProps {
  title: ReactNode;
  description?: ReactNode;
  /** An <IconTile> or similar mark. */
  icon?: ReactNode;
  actions?: ReactNode;
  /** Draw a rule under the header (for flush tables and lists). */
  divided?: boolean;
  className?: string;
}

export function CardHeader({ title, description, icon, actions, divided, className }: CardHeaderProps) {
  return (
    <header className={cx("flex items-center gap-item px-5", divided ? "border-b border-line-subtle py-3.5" : "pt-5", className)}>
      {icon}
      <div className="min-w-0 flex-1">
        <h3 className="truncate text-lg font-semibold text-fg">{title}</h3>
        {description && <p className="mt-related truncate text-sm text-fg-muted">{description}</p>}
      </div>
      {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
    </header>
  );
}

/** The card body (the card itself is the white surface). */
export function CardBody({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cx("relative flex-1", className)}>{children}</div>;
}

export function CardFooter({ className, children }: { className?: string; children: ReactNode }) {
  return <footer className={cx("border-t border-line-subtle px-5 py-3 text-sm text-fg-muted", className)}>{children}</footer>;
}

const tileTones = {
  accent: "bg-linear-to-b from-accent-light to-accent text-fg-inverse",
  teal: "bg-linear-to-b from-[#2fd1b4] to-[#14a88f] text-fg-inverse",
  rose: "bg-linear-to-b from-[#ff7a9a] to-[#f04f75] text-fg-inverse",
  orange: "bg-linear-to-b from-[#ff9a5a] to-[#f2702e] text-fg-inverse",
  neutral: "bg-surface text-fg-secondary shadow-button",
  dashed: "border border-dashed border-line-strong bg-surface text-fg-muted",
};

/** 32px rounded icon tile that marks card headers. */
export function IconTile({ tone = "accent", className, children }: { tone?: keyof typeof tileTones; className?: string; children: ReactNode }) {
  return (
    <span className={cx("inline-flex size-8 shrink-0 items-center justify-center rounded-[10px] [&_svg]:size-4", tileTones[tone], className)}>
      {children}
    </span>
  );
}
