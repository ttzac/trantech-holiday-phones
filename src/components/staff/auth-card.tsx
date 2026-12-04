import type { ReactNode } from "react";
import { CalendarClock, ClipboardCheck, ShieldCheck } from "lucide-react";
import { TranTechLogo } from "@/components/brand/logo";

const POINTS = [
  { icon: CalendarClock, title: "Holiday phone arrangements", text: "Every client's closures and call handling in one place." },
  { icon: ClipboardCheck, title: "Checked before it's done", text: "Each setup is ticked off, verified and then completed." },
  { icon: ShieldCheck, title: "Staff only", text: "Microsoft 365 sign-in plus your authenticator app." },
];

/**
 * Staff sign-in frame: a navy brand panel beside the form (the panel folds away on small screens).
 * Same navy-to-indigo glow as the closure summary; plain CSS, nothing animated.
 */
export function AuthCard({ title, description, children, footer }: { title: string; description?: ReactNode; children: ReactNode; footer?: ReactNode }) {
  return (
    <div className="grid min-h-dvh bg-surface lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
      <aside className="relative isolate hidden overflow-hidden bg-linear-to-br from-sidebar via-closure-from to-closure-to p-12 text-fg-inverse lg:flex lg:flex-col lg:justify-between">
        <span aria-hidden className="pointer-events-none absolute -right-24 -top-24 -z-10 size-96 rounded-full bg-cyan/25 blur-3xl" />
        <span aria-hidden className="pointer-events-none absolute -bottom-32 left-1/4 -z-10 size-96 rounded-full bg-accent/40 blur-3xl" />
        <TranTechLogo tone="dark" className="h-10 w-auto self-start" />
        <div className="max-w-md">
          <h2 className="text-4xl font-semibold leading-tight tracking-tight">Phone Planner</h2>
          <p className="mt-3 text-lg text-fg-inverse/75">Know when each client&apos;s phones close, how calls are handled, and who is setting it up.</p>
          <ul className="mt-10 flex flex-col gap-5">
            {POINTS.map(({ icon: Icon, title: t, text }) => (
              <li key={t} className="flex gap-3.5">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-md bg-fg-inverse/10 ring-1 ring-inset ring-fg-inverse/15">
                  <Icon aria-hidden className="size-4 text-cyan" />
                </span>
                <span>
                  <span className="block text-base font-medium">{t}</span>
                  <span className="block text-base text-fg-inverse/65">{text}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
        <p className="text-sm text-fg-inverse/50">TranTech Computers</p>
      </aside>

      <main className="flex flex-col items-center justify-center bg-app px-4 py-12 sm:px-8">
        <div className="w-full max-w-[400px]">
          <TranTechLogo className="mb-10 h-10 w-auto lg:hidden" />
          <h1 className="text-2xl font-semibold text-fg">{title}</h1>
          {description && <p className="mt-2 text-base text-fg-secondary">{description}</p>}
          <div className="mt-8">{children}</div>
          {footer && <div className="mt-6 text-base text-fg-secondary">{footer}</div>}
        </div>
      </main>
    </div>
  );
}
