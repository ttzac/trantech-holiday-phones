"use client";

import { DateSegment, type DateSegmentProps } from "react-aria-components";

const segment =
  "rounded-[4px] px-0.5 tabular text-fg outline-none data-placeholder:text-fg-muted data-focused:bg-accent data-focused:text-white data-[type=literal]:px-0 data-[type=literal]:text-fg-muted data-disabled:text-fg-disabled";

/**
 * Date/time segment. Node and browsers ship different ICU data: Node formats "9:00 AM"
 * with a narrow no-break space (U+202F), Chrome with a plain space, which breaks hydration.
 * Normalising literal separators keeps server and client output identical.
 */
export function Segment({ segment: seg }: { segment: DateSegmentProps["segment"] }) {
  return (
    <DateSegment segment={seg} className={segment}>
      {seg.type === "literal" ? seg.text.replace(/[  ]/g, " ") : undefined}
    </DateSegment>
  );
}
