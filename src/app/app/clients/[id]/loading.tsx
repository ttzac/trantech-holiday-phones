import { DetailSkeleton, HeaderSkeleton, Loading } from "@/components/staff/skeletons";

export default function ClientLoading() {
  return (
    <Loading header={<HeaderSkeleton back="Clients" actions={1} />}>
      <DetailSkeleton main={[4, 7]} aside={[5, 4, 4]} className="xl:grid-cols-2" />
    </Loading>
  );
}
