import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import type { Tone } from "@/lib/labels";

export function cx(...parts: (string | false | null | undefined)[]) {
  return parts.filter(Boolean).join(" ");
}

type Variant = "primary" | "secondary" | "ghost" | "danger";
type Size = "sm" | "md" | "lg";

const base =
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-[var(--radius-control)] font-medium transition-[background-color,border-color,color,transform] duration-150 ease-[var(--ease-out)] active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50 select-none";
const variants: Record<Variant, string> = {
  // A hairline of inner light on the top edge gives filled buttons some material without a gradient.
  primary: "bg-brand text-white hover:bg-brand-hover shadow-[inset_0_1px_0_rgb(255_255_255/0.12),0_1px_2px_rgb(12_14_41/0.2)]",
  secondary: "bg-surface text-ink border border-line-strong hover:border-[rgb(12_14_41/0.28)] hover:bg-[#fafbfc] shadow-[var(--shadow-hairline)]",
  ghost: "text-ink-2 hover:bg-sunken",
  danger: "bg-surface text-danger border border-[rgb(179_38_58/0.3)] hover:bg-danger-soft",
};
const sizes: Record<Size, string> = {
  sm: "h-8 px-3 text-[13px]",
  md: "h-9 px-4 text-sm",
  lg: "h-12 px-6 text-[15px]",
};

export function buttonClass(variant: Variant = "secondary", size: Size = "md", extra?: string) {
  return cx(base, variants[variant], sizes[size], extra);
}

export function Button({ variant = "secondary", size = "md", className, ...props }: ComponentProps<"button"> & { variant?: Variant; size?: Size }) {
  return <button type="button" className={buttonClass(variant, size, className)} {...props} />;
}

export function LinkButton({ variant = "secondary", size = "md", className, ...props }: ComponentProps<typeof Link> & { variant?: Variant; size?: Size }) {
  return <Link className={buttonClass(variant, size, className)} {...props} />;
}

const toneDot: Record<Tone, string> = {
  neutral: "bg-subtle",
  info: "bg-accent",
  progress: "bg-brand",
  success: "bg-success",
  warning: "bg-[#d48a1a]",
  danger: "bg-danger",
};
const toneText: Record<Tone, string> = {
  neutral: "text-muted",
  info: "text-ink-2",
  progress: "text-ink-2",
  success: "text-success",
  warning: "text-warning",
  danger: "text-danger",
};

/** Status as quiet text with a dot. Deliberately not a pill badge. */
export function Status({ tone, children, className }: { tone: Tone; children: ReactNode; className?: string }) {
  return (
    <span className={cx("inline-flex items-center gap-2 text-[13px] font-medium", toneText[tone], className)}>
      <span aria-hidden className={cx("size-1.5 rounded-full", toneDot[tone])} />
      {children}
    </span>
  );
}

export function PageHeader({ title, description, actions, back }: { title: string; description?: ReactNode; actions?: ReactNode; back?: { href: string; label: string } }) {
  return (
    <header className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        {back && (
          <Link href={back.href} className="mb-2 inline-flex items-center gap-1 text-[13px] text-muted hover:text-ink">
            <span aria-hidden>←</span> {back.label}
          </Link>
        )}
        <h1 className="text-[22px] leading-tight text-ink">{title}</h1>
        {description && <p className="mt-1 max-w-2xl text-[14px] text-muted">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

export function Panel({ title, description, actions, children, className, flush }: { title?: ReactNode; description?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string; flush?: boolean }) {
  return (
    <section className={cx("rounded-[var(--radius-panel)] border border-line bg-surface shadow-[var(--shadow-hairline)]", className)}>
      {(title || actions) && (
        <div className="flex items-start justify-between gap-4 border-b border-line px-5 py-4">
          <div className="min-w-0">
            {title && <h2 className="text-[15px] text-ink">{title}</h2>}
            {description && <p className="mt-0.5 text-[13px] text-muted">{description}</p>}
          </div>
          {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
        </div>
      )}
      <div className={flush ? "" : "p-5"}>{children}</div>
    </section>
  );
}

export function Empty({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
      <p className="text-[15px] font-medium text-ink">{title}</p>
      {children && <p className="mt-1 max-w-sm text-[13px] text-muted">{children}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Field({ label, htmlFor, hint, error, children, optional, className }: { label: ReactNode; htmlFor?: string; hint?: ReactNode; error?: string | null; children: ReactNode; optional?: boolean; className?: string }) {
  return (
    <div className={cx("flex flex-col gap-1.5", className)}>
      <label id={htmlFor ? `${htmlFor}-label` : undefined} htmlFor={htmlFor} className="text-[13px] font-medium text-ink-2">
        {label}
        {optional && <span className="ml-1 font-normal text-subtle">(optional)</span>}
      </label>
      {children}
      {hint && !error && <p className="text-[12px] text-muted">{hint}</p>}
      {error && (
        <p role="alert" className="text-[12px] font-medium text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

export function Notice({ tone = "info", title, children, className }: { tone?: "info" | "warning" | "danger" | "success"; title?: ReactNode; children?: ReactNode; className?: string }) {
  const styles = {
    info: "border-[rgb(0_115_158/0.2)] bg-accent-soft text-ink-2",
    warning: "border-[rgb(154_88_0/0.2)] bg-warning-soft text-[#5d3600]",
    danger: "border-[rgb(179_38_58/0.2)] bg-danger-soft text-[#6d1220]",
    success: "border-[rgb(18_120_74/0.2)] bg-success-soft text-[#0b4a2e]",
  }[tone];
  return (
    <div role={tone === "danger" ? "alert" : "status"} className={cx("rounded-[var(--radius-card)] border px-4 py-3 text-[13px]", styles, className)}>
      {title && <p className="font-medium">{title}</p>}
      {children && <div className={title ? "mt-0.5" : ""}>{children}</div>}
    </div>
  );
}

export function DescriptionList({ items, className }: { items: { label: ReactNode; value: ReactNode }[]; className?: string }) {
  return (
    <dl className={cx("grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-[160px_1fr]", className)}>
      {items.map((item, i) => (
        <div key={i} className="contents">
          <dt className="text-[13px] text-muted">{item.label}</dt>
          <dd className="min-w-0 text-[14px] text-ink [overflow-wrap:anywhere]">{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Stat({ label, value, href, hint }: { label: string; value: number | string; href?: string; hint?: string }) {
  const inner = (
    <>
      <span className="text-[13px] text-muted">{label}</span>
      <span className="tabular mt-1 text-[24px] font-semibold leading-none text-ink">{value}</span>
      {hint && <span className="mt-1 text-[12px] text-subtle">{hint}</span>}
    </>
  );
  const cls = "flex flex-col rounded-[var(--radius-card)] px-4 py-3";
  return href ? (
    <Link href={href} className={cx(cls, "transition-colors hover:bg-sunken")}>
      {inner}
    </Link>
  ) : (
    <div className={cls}>{inner}</div>
  );
}
