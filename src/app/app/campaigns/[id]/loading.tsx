import { Card, CardBody } from "@/components/ui/card";
import { Bone, DetailSkeleton, HeaderSkeleton, Loading } from "@/components/staff/skeletons";

export default function CampaignLoading() {
  return (
    <Loading header={<HeaderSkeleton back="Campaigns" actions={2} />}>
      <Card className="mb-6">
        <CardBody>
          <div className="grid grid-cols-2 sm:grid-cols-4">
            {Array.from({ length: 8 }, (_, i) => (
              <div key={i} className="p-5">
                <Bone className="h-3 w-16" />
                <Bone className="mt-3 h-8 w-10" />
              </div>
            ))}
          </div>
        </CardBody>
      </Card>
      <DetailSkeleton main={[8]} aside={[3, 5]} className="xl:grid-cols-[minmax(0,1fr)_340px]" />
    </Loading>
  );
}
