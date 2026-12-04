import { PageHeader } from "@/components/ui/page-header";
import { Loading, PanelSkeleton } from "@/components/staff/skeletons";

export default function ImportClientsLoading() {
  return (
    <Loading header={<PageHeader back={{ href: "/app/clients", label: "Clients" }} title="Import clients" description="Upload a CSV, check the preview, then import. Nothing is saved until you confirm." />}>
      <PanelSkeleton lines={4} className="max-w-3xl" />
    </Loading>
  );
}
