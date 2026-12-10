import { Bone, Loading } from "@/components/staff/skeletons";

export default function OverviewLoading() {
  return (
    <Loading>
      <header className="mb-section">
        <Bone className="h-8 w-40 max-w-full" />
        <Bone className="mt-2.5 h-4 w-48" />
      </header>
      <div className="flex flex-col gap-section">
        <Bone className="h-52 w-full rounded-xl" />
        <div className="grid grid-cols-1 gap-section xl:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] xl:gap-x-8">
          <div className="flex flex-col gap-item">
            <Bone className="mx-1 h-6 w-32" />
            <Bone className="h-60 w-full rounded-xl" />
          </div>
          <div className="flex flex-col gap-item">
            <Bone className="mx-1 h-6 w-40" />
            <Bone className="h-60 w-full rounded-xl" />
          </div>
        </div>
      </div>
    </Loading>
  );
}
