import { FormSkeleton, HeaderSkeleton, Loading } from "@/components/staff/skeletons";

export default function EditCampaignLoading() {
  return (
    <Loading header={<HeaderSkeleton back="Campaign" />}>
      <FormSkeleton fields={8} />
    </Loading>
  );
}
