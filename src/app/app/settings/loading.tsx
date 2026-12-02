import { Loading, PanelSkeleton } from "@/components/staff/skeletons";

/** Shown under the settings header and tabs, which stay in place while a tab loads. */
export default function SettingsLoading() {
  return (
    <Loading>
      <div className="max-w-3xl space-y-6">
        <PanelSkeleton lines={4} />
        <PanelSkeleton lines={3} />
      </div>
    </Loading>
  );
}
