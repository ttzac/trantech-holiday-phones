import { Bone, Loading } from "@/components/staff/skeletons";

function TableSkeleton({ rows }: { rows: number }) {
  return (
    <div className="flex flex-col gap-3">
      <Bone className="h-6 w-40" />
      <ul className="divide-y divide-line-subtle overflow-hidden rounded-sm border border-line bg-surface">
        {Array.from({ length: rows }, (_, i) => (
          <li key={i} className="flex items-center justify-between gap-3 px-4 py-3.5">
            <div className="flex flex-col gap-2">
              <Bone className="h-4 w-48 max-w-full" />
              <Bone className="h-3.5 w-32" />
            </div>
            <Bone className="h-8 w-28" />
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function OverviewLoading() {
  return (
    <Loading>
      <div className="flex flex-col gap-8">
        <header className="flex items-center justify-between gap-3">
          <div>
            <Bone className="h-8 w-36" />
            <Bone className="mt-2 h-4 w-56" />
          </div>
          <Bone className="h-10 w-36" />
        </header>
        <Bone className="h-12 w-full max-w-lg" />
        <TableSkeleton rows={4} />
        <TableSkeleton rows={3} />
        <TableSkeleton rows={2} />
      </div>
    </Loading>
  );
}
