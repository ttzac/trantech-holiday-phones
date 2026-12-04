import { PageHeader } from "@/components/ui/page-header";
import { FormSkeleton, Loading } from "@/components/staff/skeletons";

export default function NewCampaignLoading() {
  return (
    <Loading header={<PageHeader back={{ href: "/app/campaigns", label: "Campaigns" }} title="New campaign" description="Saved as a draft. Add clients and review before launching." />}>
      <FormSkeleton fields={8} />
    </Loading>
  );
}
