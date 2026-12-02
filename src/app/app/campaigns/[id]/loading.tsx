import { Bone, DetailSkeleton, HeaderSkeleton, Loading } from "@/components/staff/skeletons";

export default function CampaignLoading() {
  return (
    <Loading header={<HeaderSkeleton back="Campaigns" actions={2} />}>
      <div className="mb-6 grid grid-cols-2 gap-1 rounded-[var(--radius-panel)] border border-line bg-surface p-1 shadow-[var(--shadow-hairline)] sm:grid-cols-4 xl:grid-cols-8">
        {Array.from({ length: 8 }, (_, i) => (
          <div key={i} className="px-4 py-3">
            <Bone className="h-3 w-16" />
            <Bone className="mt-2.5 h-6 w-8" />
          </div>
        ))}
      </div>
      <DetailSkeleton main={[8]} aside={[3, 5]} className="xl:grid-cols-[minmax(0,1fr)_340px]" />
    </Loading>
  );
}
