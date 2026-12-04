import type { CSSProperties, ReactNode } from "react";
import { ChevronLeft } from "lucide-react";
import { Card, CardBody } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { cx } from "@/utils/cx";

/*
 * Loading screens for the staff workspace, used by each route's loading.tsx.
 *
 * A loading.tsx lets Next.js prefetch the route shell and switch screens the moment a link is
 * clicked, instead of waiting for the server render. Static page titles are shown for real, so
 * only the data area is placeholder. Placeholders are Vantu <Skeleton> blocks that mirror the
 * loaded layout so nothing jumps when content arrives.
 */

/** A placeholder block. Pass `style` for exact widths. */
export function Bone({ className, style }: { className?: string; style?: CSSProperties }) {
  return <div aria-hidden className={cx("animate-shimmer rounded-xs bg-muted", className)} style={style} />;
}

function BoneWidth({ className, width }: { className?: string; width: string | number }) {
  return <Bone className={className} style={{ width }} />;
}

/** Announces loading to assistive tech while the placeholder body is shown. */
export function Loading({ header, children }: { header?: ReactNode; children: ReactNode }) {
  return (
    <div aria-busy="true">
      {header}
      <p role="status" className="sr-only">
        Loading
      </p>
      <div>{children}</div>
    </div>
  );
}

/** Header for pages whose title comes from data (a client, request or campaign). */
export function HeaderSkeleton({ back, actions = 0 }: { back?: string; actions?: number }) {
  return (
    <header className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        {back && (
          <span className="mb-2 inline-flex items-center gap-1 text-sm font-medium text-fg-secondary">
            <ChevronLeft aria-hidden className="size-3.5" /> {back}
          </span>
        )}
        <Skeleton className="h-7 w-72 max-w-full" />
        <Skeleton className="mt-2.5 h-4 w-96 max-w-full" />
      </div>
      {actions > 0 && (
        <div className="flex gap-2">
          {Array.from({ length: actions }, (_, i) => (
            <Skeleton key={i} className="h-10 w-28 rounded-md" />
          ))}
        </div>
      )}
    </header>
  );
}

/** Filter tabs above a list. */
export function TabsSkeleton({ widths }: { widths: number[] }) {
  return (
    <div className="mb-4 flex h-10 gap-6 border-b border-line">
      {widths.map((w, i) => (
        <span key={i} className="flex items-center">
          <BoneWidth className="h-3" width={w} />
        </span>
      ))}
    </div>
  );
}

/** A table card with a header row and placeholder rows. `columns` are relative widths. */
export function TableSkeleton({ columns, rows = 8 }: { columns: number[]; rows?: number }) {
  const grid = { gridTemplateColumns: columns.map((c) => `minmax(0,${c}fr)`).join(" ") };
  return (
    <Card>
      <CardBody>
        <div className="m-1 grid gap-6 rounded-[10px] bg-subtle px-3 py-3" style={grid}>
          {columns.map((_, i) => (
            <Skeleton key={i} className="h-3 w-16 max-w-full" />
          ))}
        </div>
        <div className="divide-y divide-line-subtle">
          {Array.from({ length: rows }, (_, r) => (
            <div key={r} className="grid h-12 items-center gap-6 px-4" style={grid}>
              {columns.map((_, c) => (
                <BoneWidth key={c} className="h-3.5" width={`${50 + ((r * 7 + c * 13) % 40)}%`} />
              ))}
            </div>
          ))}
        </div>
      </CardBody>
    </Card>
  );
}

/** A card with a title bar and `lines` of placeholder content. */
export function PanelSkeleton({ lines = 3, title = true, className }: { lines?: number; title?: boolean; className?: string }) {
  return (
    <Card className={className}>
      {title && (
        <div className="px-3 py-4">
          <Skeleton className="h-4 w-40" />
        </div>
      )}
      <CardBody className="space-y-3.5 p-5">
        {Array.from({ length: lines }, (_, i) => (
          <BoneWidth key={i} className="h-3.5" width={`${92 - ((i * 17) % 40)}%`} />
        ))}
      </CardBody>
    </Card>
  );
}

/** Two-column detail layout: cards on the left, a narrower side column. */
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

/** A form page: labelled fields inside one card. */
export function FormSkeleton({ fields = 6 }: { fields?: number }) {
  return (
    <Card className="max-w-3xl">
      <CardBody className="p-5">
        <div className="grid gap-5 sm:grid-cols-2">
          {Array.from({ length: fields }, (_, i) => (
            <div key={i} className="space-y-2">
              <Skeleton className="h-3.5 w-24" />
              <Skeleton className="h-10 w-full rounded-md" />
            </div>
          ))}
        </div>
      </CardBody>
    </Card>
  );
}
