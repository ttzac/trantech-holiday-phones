import { PageHeader } from "@/components/ui/page-header";
import { Bone, Loading, TableSkeleton } from "@/components/staff/skeletons";

export default function ClientsLoading() {
  return (
    <Loading header={<PageHeader title="Clients" description="Businesses, their contacts, sites and phone systems." />}>
      <div className="mb-item flex flex-col gap-item">
        <div className="flex flex-col gap-item sm:flex-row">
          <Bone className="h-11 flex-1 rounded-md" />
          <Bone className="h-11 rounded-md sm:w-40" />
          <Bone className="h-11 rounded-md sm:w-56" />
        </div>
        <div className="flex items-center justify-between">
          <Bone className="h-8 w-40 rounded-[10px]" />
          <Bone className="h-4 w-24" />
        </div>
      </div>
      <TableSkeleton columns={[28, 24, 8, 10, 12, 18]} rows={10} />
    </Loading>
  );
}
