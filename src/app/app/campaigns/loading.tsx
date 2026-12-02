import { PageHeader } from "@/components/ui";
import { Loading, TableSkeleton, TabsSkeleton } from "@/components/staff/skeletons";

export default function CampaignsLoading() {
  return (
    <Loading header={<PageHeader title="Campaigns" description="One campaign per holiday period. Each client gets a personal link and is tracked through to completion." />}>
      <TabsSkeleton widths={[48, 60]} />
      <TableSkeleton columns={[28, 14, 18, 14, 14]} rows={5} />
    </Loading>
  );
}
