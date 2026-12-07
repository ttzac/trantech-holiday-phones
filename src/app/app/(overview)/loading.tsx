import { Bone, Loading } from "@/components/staff/skeletons";
import { Card } from "@/components/ui/card";

function SectionSkeleton({ rows }: { rows: number }) {
  return (
    <div className="flex flex-col gap-item">
      <Bone className="mx-1 h-6 w-44" />
      <Card className="rounded-2xl border-line-subtle">
        <ul className="divide-y divide-line-subtle">
          {Array.from({ length: rows }, (_, i) => (
            <li key={i} className="flex items-center justify-between gap-item px-5 py-3.5">
              <div className="flex flex-col gap-2">
                <Bone className="h-4 w-48 max-w-full" />
                <Bone className="h-3 w-28" />
              </div>
              <Bone className="h-5 w-24 rounded-full" />
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}

export default function OverviewLoading() {
  return (
    <Loading>
      <header className="mb-section">
        <Bone className="h-4 w-36" />
        <Bone className="mt-2 h-8 w-80 max-w-full" />
        <Bone className="mt-2.5 h-4 w-40" />
      </header>
      <div className="mb-section grid gap-item lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <Bone className="min-h-56 rounded-2xl" />
        <div className="grid grid-cols-2 gap-item">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="flex flex-col gap-2 rounded-2xl border border-line-subtle bg-surface p-5">
              <Bone className="mb-item size-9 rounded-full" />
              <Bone className="h-9 w-12" />
              <Bone className="h-4 w-24" />
            </div>
          ))}
        </div>
      </div>
      <div className="grid gap-section xl:grid-cols-[minmax(0,1fr)_340px] xl:gap-x-group">
        <div className="flex flex-col gap-section">
          <SectionSkeleton rows={4} />
          <SectionSkeleton rows={4} />
        </div>
        <div className="flex flex-col gap-section">
          <SectionSkeleton rows={3} />
          <SectionSkeleton rows={4} />
        </div>
      </div>
    </Loading>
  );
}
