import type { ReactNode } from "react";
import type { Tone } from "@/lib/labels";
import { Badge, type BadgeTone } from "./badge";

const tones: Record<Tone, BadgeTone> = {
  neutral: "neutral",
  info: "info",
  progress: "accent",
  success: "success",
  warning: "warning",
  danger: "error",
};

/** A status from `lib/labels.ts` as a Vantu badge. */
export function StatusBadge({ tone, children, className }: { tone: Tone; children: ReactNode; className?: string }) {
  return (
    <Badge tone={tones[tone]} className={className}>
      {children}
    </Badge>
  );
}
