import { PageHeader } from "@/components/ui/page-header";
import { Panel } from "@/components/ui/panel";
import { Bone, Loading } from "@/components/staff/skeletons";

export default function ActivityLoading() {
  return (
    <Loading header={<PageHeader title="Activity" description="Every status change across all requests, newest first." />}>
      <Panel flush>
        <div className="divide-y divide-line-subtle">
          {Array.from({ length: 10 }, (_, i) => (
            <div key={i} className="grid gap-2 px-5 py-3.5 sm:grid-cols-[150px_1fr]">
              <Bone className="h-3 w-24" />
              <Bone className="h-3" style={{ width: `${70 - ((i * 11) % 30)}%` }} />
            </div>
          ))}
        </div>
      </Panel>
    </Loading>
  );
}
