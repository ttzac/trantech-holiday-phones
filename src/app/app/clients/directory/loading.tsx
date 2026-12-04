import { PageHeader } from "@/components/ui/page-header";
import { Loading, PanelSkeleton, TableSkeleton } from "@/components/staff/skeletons";

export default function DirectoryLoading() {
  return (
    <Loading header={<PageHeader back={{ href: "/app/clients", label: "Clients" }} title="Autotask directory" description="Companies and contacts from Autotask, kept encrypted. They aren't clients until you add one." />}>
      <PanelSkeleton lines={2} className="mb-6" />
      <TableSkeleton columns={[30, 20, 20, 15]} rows={6} />
    </Loading>
  );
}
