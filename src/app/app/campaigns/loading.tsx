import { PageHeader } from "@/components/ui/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { Loading, TabsSkeleton } from "@/components/staff/skeletons";

export default function CampaignsLoading() {
  return (
    <Loading header={<PageHeader title="Campaigns" description="One campaign per holiday period. Each client gets a personal link and is tracked through to completion." />}>
      <TabsSkeleton widths={[48, 60]} />
      <div className="grid gap-4 lg:grid-cols-2">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-52 w-full rounded-lg" />
        ))}
      </div>
    </Loading>
  );
}
