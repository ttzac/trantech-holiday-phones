"use client";

import { Download, Ellipsis, FilterX } from "lucide-react";
import { IconButton } from "@/components/ui/icon-button";
import { Menu, MenuItem, MenuSeparator, MenuTrigger } from "@/components/ui/menu";
import { REQUEST_VIEW_LABELS, type RequestViewId } from "@/lib/staff/views";
import { cx } from "@/utils/cx";

const PRIMARY: RequestViewId[] = ["all", "review", "upcoming", "client", "ready", "completed"];
const MORE: RequestViewId[] = ["mine", "configured"];

export function RequestFilters({
  view,
  counts,
  onView,
  campaignId,
  onClearCampaign,
}: {
  view: RequestViewId;
  counts: Record<string, number>;
  onView: (v: RequestViewId) => void;
  campaignId: string | undefined;
  onClearCampaign: () => void;
}) {
  const chips = PRIMARY.includes(view) ? PRIMARY : [...PRIMARY, view];
  return (
    <div className="flex items-center gap-2">
      <div role="group" aria-label="Status filters" className="flex min-w-0 flex-1 snap-x snap-proximity gap-1.5 overflow-x-auto pr-4 [mask-image:linear-gradient(to_right,black_calc(100%-24px),transparent)] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {chips.map((v) => {
          const on = v === view;
          const n = counts[v];
          return (
            <button
              key={v}
              type="button"
              aria-pressed={on}
              onClick={() => onView(v)}
              className={cx(
                "inline-flex h-8 shrink-0 snap-start cursor-pointer whitespace-nowrap items-center gap-1.5 rounded-full border px-3 text-sm font-medium outline-none transition-colors duration-100 motion-safe:active:scale-[0.97] focus-visible:shadow-focus",
                on ? "border-accent-soft-border bg-accent-soft text-accent-text" : "border-line bg-surface text-fg-secondary hover:bg-subtle hover:text-fg",
              )}
            >
              {REQUEST_VIEW_LABELS[v]}
              {n ? <span className="tabular text-fg-muted">{n}</span> : null}
            </button>
          );
        })}
      </div>
      <MenuTrigger>
        <IconButton variant="ghost" size="sm" aria-label="More filters and actions">
          <Ellipsis />
        </IconButton>
        <Menu
          onAction={(key) => {
            if (key === "clear-campaign") onClearCampaign();
            else if (typeof key === "string" && key.startsWith("view:")) onView(key.slice(5) as RequestViewId);
          }}
        >
          {MORE.map((v) => (
            <MenuItem key={v} id={`view:${v}`} textValue={REQUEST_VIEW_LABELS[v]}>
              {REQUEST_VIEW_LABELS[v]}
              {counts[v] ? ` (${counts[v]})` : ""}
            </MenuItem>
          ))}
          {campaignId && (
            <MenuItem id="clear-campaign" icon={<FilterX />}>
              Clear campaign filter
            </MenuItem>
          )}
          <MenuSeparator />
          <MenuItem id="export" href={`/api/export/requests${campaignId ? `?campaign=${campaignId}` : ""}`} icon={<Download />} target="_blank" textValue="Export CSV">
            Export CSV
          </MenuItem>
        </Menu>
      </MenuTrigger>
    </div>
  );
}
