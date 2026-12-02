import { Bone, DetailSkeleton, Loading } from "@/components/staff/skeletons";

export default function OverviewLoading() {
  return (
    <Loading>
      <header className="mb-6">
        <Bone className="h-3 w-40" />
        <Bone className="mt-2.5 h-[22px] w-72 max-w-full" />
      </header>
      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="rounded-[var(--radius-card)] border border-line bg-surface px-4 py-3 shadow-[var(--shadow-hairline)]">
            <Bone className="h-3 w-20" />
            <Bone className="mt-2.5 h-[26px] w-10" />
          </div>
        ))}
      </div>
      <DetailSkeleton main={[4, 4]} aside={[3, 4]} className="xl:grid-cols-[minmax(0,1fr)_360px]" />
    </Loading>
  );
}
