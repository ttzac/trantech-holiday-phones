import { PageHeader } from "@/components/ui/page-header";
import { DetailSkeleton, Loading } from "@/components/staff/skeletons";

export default function TemplatesLoading() {
  return (
    <Loading header={<PageHeader title="Greeting templates" description="Recommended wording clients can use as-is or edit. Variables fill in automatically from each client's answers." />}>
      <DetailSkeleton main={[4, 4, 4]} aside={[6]} className="xl:grid-cols-[minmax(0,1fr)_320px]" />
    </Loading>
  );
}
