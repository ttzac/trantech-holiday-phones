import { ChevronLeft } from "lucide-react";
import type { ReactNode } from "react";
import { IconTile } from "./card";
import { LinkButton } from "./link-button";

/** Page title, one-line description and the page's actions. `back` renders a quiet link above the title; `eyebrow` a short muted line (e.g. the date). */
export function PageHeader({ title, description, actions, back, icon, meta, eyebrow }: { title: ReactNode; description?: ReactNode; actions?: ReactNode; back?: { href: string; label: string }; icon?: ReactNode; meta?: ReactNode; eyebrow?: ReactNode }) {
  return (
    <header className="mb-section flex flex-col gap-group sm:flex-row sm:items-center sm:justify-between">
      <div className="flex min-w-0 items-start gap-4">
        {icon && <IconTile tone="accent" className="size-12 rounded-md [&_svg]:size-6">{icon}</IconTile>}
        <div className="min-w-0">
        {back && (
          <LinkButton href={back.href} tone="gray" size="sm" leadingIcon={<ChevronLeft aria-hidden />} className="mb-item">
            {back.label}
          </LinkButton>
        )}
        {eyebrow && <p className="mb-related text-base font-medium text-fg-muted">{eyebrow}</p>}
        <h1 className="text-title text-fg">{title}</h1>
        {description && <p className="mt-related max-w-2xl text-base text-fg-secondary">{description}</p>}
        {meta && <div className="mt-item flex flex-wrap items-center gap-2">{meta}</div>}
        </div>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-item">{actions}</div>}
    </header>
  );
}
