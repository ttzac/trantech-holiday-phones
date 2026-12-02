import type { CSSProperties, ReactNode } from "react";
import { cx } from "@/components/ui";

/*
 * Loading screens for the staff workspace, used by each route's loading.tsx.
 *
 * A loading.tsx lets Next.js prefetch the route shell and switch screens the moment a link is
 * clicked, instead of waiting for the server render. Static page titles are shown for real, so
 * only the data area is placeholder. Placeholders are static blocks (no shimmer) that fade in
 * after a short delay, so a fast response never flashes them.
 */

export function Bone({ className, style }: { className?: string; style?: CSSProperties }) {
  return <span aria-hidden className={cx("skeleton block", className)} style={style} />;
}

/** Announces loading to assistive tech; the placeholder body fades in after a short delay. */
export function Loading({ header, children }: { header?: ReactNode; children: ReactNode }) {
  return (
    <div aria-busy="true">
      {header}
      <p role="status" className="sr-only">
        Loading
      </p>
      <div className="animate-appear">{children}</div>
    </div>
  );
}

/** Header for pages whose title comes from data (a client, request or campaign). */
export function HeaderSkeleton({ back, actions = 0 }: { back?: string; actions?: number }) {
  return (
    <header className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        {back && (
          <span className="mb-2 inline-flex items-center gap-1 text-[13px] text-muted">
            <span aria-hidden>←</span> {back}
          </span>
        )}
        <div className="animate-appear">
          <Bone className="h-[26px] w-72 max-w-full" />
          <Bone className="mt-2.5 h-3.5 w-96 max-w-full" />
        </div>
      </div>
      {actions > 0 && (
        <div className="flex animate-appear gap-2">
          {Array.from({ length: actions }, (_, i) => (
            <Bone key={i} className="h-9 w-28 rounded-[var(--radius-control)]" />
          ))}
        </div>
      )}
    </header>
  );
}

/** Filter tabs above a list. The first tab is drawn as selected. */
export function TabsSkeleton({ widths }: { widths: number[] }) {
  return (
    <div className="mb-4 flex gap-1 overflow-hidden">
      {widths.map((w, i) => (
        <span key={i} className={cx("flex h-8 shrink-0 items-center rounded-[var(--radius-control)] px-3", i === 0 && "bg-surface shadow-[var(--shadow-hairline)] ring-1 ring-line")}>
          <Bone className="h-2.5" style={{ width: w }} />
        </span>
      ))}
    </div>
  );
}

const shell = "overflow-hidden rounded-[var(--radius-panel)] border border-line bg-surface shadow-[var(--shadow-hairline)]";

/** A table panel with a header row and placeholder rows. `columns` are relative widths. */
export function TableSkeleton({ columns, rows = 8 }: { columns: number[]; rows?: number }) {
  const grid = { gridTemplateColumns: columns.map((c) => `minmax(0,${c}fr)`).join(" ") };
  return (
    <div className={shell}>
      <div className="grid gap-6 border-b border-line px-4 py-3.5" style={grid}>
        {columns.map((_, i) => (
          <Bone key={i} className="h-2.5 w-16 max-w-full" />
        ))}
      </div>
      <div className="divide-y divide-line">
        {Array.from({ length: rows }, (_, r) => (
          <div key={r} className="grid h-12 items-center gap-6 px-4" style={grid}>
            {columns.map((_, c) => (
              <Bone key={c} className="h-3" style={{ width: `${50 + ((r * 7 + c * 13) % 40)}%` }} />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

/** A panel with a title bar and `lines` of placeholder content. */
export function PanelSkeleton({ lines = 3, title = true, className }: { lines?: number; title?: boolean; className?: string }) {
  return (
    <div className={cx(shell, className)}>
      {title && (
        <div className="border-b border-line px-5 py-[18px]">
          <Bone className="h-3.5 w-40" />
        </div>
      )}
      <div className="space-y-3.5 p-5">
        {Array.from({ length: lines }, (_, i) => (
          <Bone key={i} className="h-3" style={{ width: `${92 - ((i * 17) % 40)}%` }} />
        ))}
      </div>
    </div>
  );
}

/** Two-column detail layout: panels on the left, a narrower side column. */
export function DetailSkeleton({ main = [5, 4, 3], aside = [4, 3], className = "lg:grid-cols-[minmax(0,1fr)_360px]" }: { main?: number[]; aside?: number[]; className?: string }) {
  return (
    <div className={cx("grid gap-6", className)}>
      <div className="min-w-0 space-y-6">
        {main.map((lines, i) => (
          <PanelSkeleton key={i} lines={lines} />
        ))}
      </div>
      <div className="space-y-6">
        {aside.map((lines, i) => (
          <PanelSkeleton key={i} lines={lines} />
        ))}
      </div>
    </div>
  );
}

/** A form page: labelled fields inside one panel. */
export function FormSkeleton({ fields = 6 }: { fields?: number }) {
  return (
    <div className={cx(shell, "max-w-3xl p-5")}>
      <div className="grid gap-5 sm:grid-cols-2">
        {Array.from({ length: fields }, (_, i) => (
          <div key={i} className="space-y-2">
            <Bone className="h-3 w-24" />
            <Bone className="h-10 w-full rounded-[var(--radius-control)]" />
          </div>
        ))}
      </div>
    </div>
  );
}
