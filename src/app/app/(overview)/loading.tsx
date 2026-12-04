import { Bone, DetailSkeleton, Loading } from "@/components/staff/skeletons";
import { Card, CardBody } from "@/components/ui/card";

export default function OverviewLoading() {
  return (
    <Loading>
      <header className="mb-6">
        <Bone className="h-7 w-72 max-w-full" />
        <Bone className="mt-2.5 h-4 w-40" />
      </header>
      <Card className="mb-6">
        <CardBody>
          <div className="grid grid-cols-2 gap-px bg-line-subtle md:grid-cols-4">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="flex flex-col gap-2 bg-surface p-5">
                <Bone className="h-4 w-24" />
                <Bone className="h-8 w-12" />
              </div>
            ))}
          </div>
        </CardBody>
      </Card>
      <DetailSkeleton main={[4, 4]} aside={[3, 4]} className="xl:grid-cols-[minmax(0,1fr)_360px]" />
    </Loading>
  );
}
