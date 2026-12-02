import { PageHeader } from "@/components/ui";
import { Bone, Loading, TableSkeleton } from "@/components/staff/skeletons";

export default function ClientsLoading() {
  return (
    <Loading header={<PageHeader title="Clients" description="Businesses, their contacts, sites and phone systems." />}>
      <div className="mb-4 flex gap-2">
        <Bone className="h-8 w-64 rounded-[var(--radius-control)]" />
        <Bone className="h-8 w-28 rounded-[var(--radius-control)]" />
      </div>
      <TableSkeleton columns={[26, 10, 22, 10, 16, 16]} rows={10} />
    </Loading>
  );
}
