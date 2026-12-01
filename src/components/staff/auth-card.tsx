import type { ReactNode } from "react";
import { TranTechLogo } from "@/components/brand/logo";

export function AuthCard({ title, description, children, footer }: { title: string; description?: ReactNode; children: ReactNode; footer?: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center px-4 py-12">
      <div className="w-full max-w-[400px] animate-rise">
        <TranTechLogo className="mb-8 h-10 w-auto" />
        <div className="rounded-[var(--radius-panel)] border border-line bg-surface p-6 shadow-[var(--shadow-raised)] sm:p-8">
          <h1 className="text-[20px] text-ink">{title}</h1>
          {description && <p className="mt-1.5 text-[14px] text-muted">{description}</p>}
          <div className="mt-6">{children}</div>
        </div>
        {footer && <div className="mt-6 text-center text-[13px] text-muted">{footer}</div>}
      </div>
    </div>
  );
}
