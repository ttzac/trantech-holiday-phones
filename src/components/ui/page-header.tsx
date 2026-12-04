import { ChevronLeft } from "lucide-react";
import type { ReactNode } from "react";
import { IconTile } from "./card";
import { LinkButton } from "./link-button";

/** Page title, one-line description and the page's actions. `back` renders a quiet link above the title. */
export function PageHeader({ title, description, actions, back, icon, meta }: { title: ReactNode; description?: ReactNode; actions?: ReactNode; back?: { href: string; label: string }; icon?: ReactNode; meta?: ReactNode }) {
  return (
    <header className="mb-8 flex flex-col gap-5 border-b border-line pb-6 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex min-w-0 items-start gap-4">
        {icon && <IconTile tone="accent" className="size-12 rounded-md [&_svg]:size-6">{icon}</IconTile>}
        <div className="min-w-0">
        {back && (
          <LinkButton href={back.href} tone="gray" size="sm" leadingIcon={<ChevronLeft aria-hidden />} className="mb-2">
            {back.label}
          </LinkButton>
        )}
        <h1 className="text-2xl font-semibold text-fg">{title}</h1>
        {description && <p className="mt-1.5 max-w-2xl text-base text-fg-secondary">{description}</p>}
        {meta && <div className="mt-3 flex flex-wrap items-center gap-2">{meta}</div>}
        </div>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-3">{actions}</div>}
    </header>
  );
}
