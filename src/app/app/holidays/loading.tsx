import { PageHeader } from "@/components/ui";
import { Bone, DetailSkeleton, Loading, TabsSkeleton } from "@/components/staff/skeletons";

export default function HolidaysLoading() {
  return (
    <Loading header={<PageHeader title="Holiday calendar" description="Public holidays from official sources. Add regional or company dates, and hide any that don't apply." />}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Bone className="mb-4 ml-9 h-4 w-12" />
        <TabsSkeleton widths={[28, 28, 28, 28, 28, 28, 28, 28]} />
      </div>
      <DetailSkeleton main={[12]} aside={[6]} className="xl:grid-cols-[minmax(0,1fr)_360px]" />
    </Loading>
  );
}
