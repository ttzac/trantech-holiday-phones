import { PageHeader } from "@/components/ui/page-header";
import { Bone, Loading, PanelSkeleton } from "@/components/staff/skeletons";

export default function HolidaysLoading() {
  return (
    <Loading header={<PageHeader title="Public holidays" description="What clients see in their portal." />}>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <Bone className="h-5 w-28" />
        <Bone className="h-11 w-96 max-w-full" />
      </div>
      <div className="mb-8 grid gap-3 sm:grid-cols-3">
        <Bone className="h-24" />
        <Bone className="h-24" />
        <Bone className="h-24" />
      </div>
      <PanelSkeleton />
    </Loading>
  );
}
