import { Bone, Loading } from "@/components/staff/skeletons";

function ListSkeleton({ rows }: { rows: number }) {
  return (
    <div className="flex flex-col gap-item">
      <Bone className="mx-1 h-6 w-44" />
      <ul className="divide-y divide-line-subtle rounded-2xl border border-line-subtle bg-surface">
        {Array.from({ length: rows }, (_, i) => (
          <li key={i} className="flex items-center justify-between gap-item px-4 py-3">
            <div className="flex flex-col gap-2">
              <Bone className="h-4 w-48 max-w-full" />
              <Bone className="h-3 w-28" />
            </div>
            <Bone className="h-5 w-24 rounded-full" />
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function OverviewLoading() {
  return (
    <Loading>
      <header className="mb-section">
        <Bone className="h-8 w-40 max-w-full" />
        <Bone className="mt-2.5 h-4 w-64" />
      </header>
      <div className="flex flex-col gap-section">
        <ListSkeleton rows={4} />
        <ListSkeleton rows={4} />
        <ListSkeleton rows={3} />
      </div>
    </Loading>
  );
}
