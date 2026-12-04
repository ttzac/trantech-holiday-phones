import { PageHeader } from "@/components/ui/page-header";
import { Bone, DetailSkeleton, Loading, TabsSkeleton } from "@/components/staff/skeletons";

export default function HolidaysLoading() {
  return (
    <Loading header={<PageHeader title="Holiday calendar" description="Public holidays from official sources. Add regional or company dates, and hide any that don't apply." />}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <Bone className="mb-4 h-5 w-28" />
        <TabsSkeleton widths={[28, 28, 28, 28, 28, 28, 28, 28]} />
      </div>
      <DetailSkeleton main={[12]} aside={[6]} className="xl:grid-cols-[minmax(0,1fr)_360px]" />
    </Loading>
  );
}
