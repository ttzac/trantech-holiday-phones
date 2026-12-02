import { DetailSkeleton, HeaderSkeleton, Loading } from "@/components/staff/skeletons";

export default function RequestLoading() {
  return (
    <Loading header={<HeaderSkeleton back="Requests" actions={1} />}>
      <DetailSkeleton main={[6, 5, 3]} aside={[5, 3]} />
    </Loading>
  );
}
