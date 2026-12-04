import { Bone } from "@/components/staff/skeletons";

/** Detail pane placeholder with the real layout: header, tabs, closure panel, summary panels, action bar. */
export default function RequestLoading() {
  return (
    <div role="status" aria-label="Loading request" className="flex h-full min-h-0 flex-col bg-app">
      <div className="shrink-0 border-b border-line bg-surface px-4 pt-3 sm:px-6">
        <Bone className="h-4 w-48" />
        <Bone className="mt-3 h-7 w-72" />
        <Bone className="mb-3 mt-2 h-4 w-80 max-w-full" />
        <div className="flex gap-2 pb-3">
          {[64, 56, 56, 64].map((w, i) => (
            <Bone key={i} className="h-5" style={{ width: w }} />
          ))}
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-hidden">
        <div className="mx-auto flex max-w-[960px] flex-col gap-4 px-4 py-5 sm:px-6">
          <Bone className="h-44 w-full rounded-xl" />
          <Bone className="h-52 w-full rounded-lg" />
          <Bone className="h-14 w-full rounded-md" />
        </div>
      </div>
      <div className="shrink-0 border-t border-line bg-surface px-4 py-3 sm:px-6">
        <div className="flex items-center justify-between">
          <Bone className="h-5 w-64" />
          <Bone className="h-10 w-40" />
        </div>
      </div>
    </div>
  );
}
