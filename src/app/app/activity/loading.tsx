import { PageHeader } from "@/components/ui";
import { Bone, Loading } from "@/components/staff/skeletons";

export default function ActivityLoading() {
  return (
    <Loading header={<PageHeader title="Activity" description="Every status change across all requests, newest first." />}>
      <div className="divide-y divide-line overflow-hidden rounded-[var(--radius-panel)] border border-line bg-surface shadow-[var(--shadow-hairline)]">
        {Array.from({ length: 10 }, (_, i) => (
          <div key={i} className="grid gap-2 px-5 py-3.5 sm:grid-cols-[150px_1fr]">
            <Bone className="h-3 w-24" />
            <Bone className="h-3" style={{ width: `${70 - ((i * 11) % 30)}%` }} />
          </div>
        ))}
      </div>
    </Loading>
  );
}
