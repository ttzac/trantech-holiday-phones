import { PageHeader } from "@/components/ui/page-header";
import { Bone, Loading, TableSkeleton } from "@/components/staff/skeletons";

export default function ClientsLoading() {
  return (
    <Loading header={<PageHeader title="Clients" description="Businesses, their contacts, sites and phone systems." />}>
      <div className="mb-4 flex gap-2">
        <Bone className="h-8 w-72 rounded-md" />
        <Bone className="h-8 w-36 rounded-md" />
      </div>
      <TableSkeleton columns={[26, 10, 22, 10, 16, 16]} rows={10} />
    </Loading>
  );
}
