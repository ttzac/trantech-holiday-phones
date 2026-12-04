import { PageHeader } from "@/components/ui/page-header";
import { Loading, TableSkeleton, TabsSkeleton } from "@/components/staff/skeletons";

export default function RequestsLoading() {
  return (
    <Loading header={<PageHeader title="Requests" description="Every client response, from first submission to verified setup." />}>
      <TabsSkeleton widths={[16, 48, 88, 80, 104, 76, 64, 64]} />
      <TableSkeleton columns={[24, 12, 16, 18, 16, 14]} rows={10} />
    </Loading>
  );
}
