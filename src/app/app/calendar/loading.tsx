import { Bone, Loading } from "@/components/staff/skeletons";

export default function CalendarLoading() {
  return (
    <Loading>
      <header className="mb-section">
        <Bone className="h-8 w-64 max-w-full" />
        <Bone className="mt-2.5 h-4 w-80 max-w-full" />
      </header>
      <Bone className="mb-group h-10 w-full max-w-xl" />
      <div className="grid grid-cols-7 gap-px overflow-hidden rounded-2xl border border-line-subtle">
        {Array.from({ length: 35 }, (_, i) => (
          <Bone key={i} className="h-28 rounded-none" />
        ))}
      </div>
    </Loading>
  );
}
