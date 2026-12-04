import { PageHeader } from "@/components/ui/page-header";
import { FormSkeleton, Loading } from "@/components/staff/skeletons";

export default function NewClientLoading() {
  return (
    <Loading header={<PageHeader back={{ href: "/app/clients", label: "Clients" }} title="Add client" description="Add sites and phone systems after saving." />}>
      <FormSkeleton fields={6} />
    </Loading>
  );
}
