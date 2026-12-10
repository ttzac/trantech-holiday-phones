"use client";

import { CalendarOff, CalendarDays, Clock, ChevronRight } from "lucide-react";
import type { ReactNode } from "react";
import { Button as AriaButton } from "react-aria-components";
import { Modal } from "@/components/ui/modal";

type Kind = "shutdown" | "holidays" | "hours";

const OPTIONS: { kind: Kind; title: string; description: string; icon: ReactNode }[] = [
  { kind: "shutdown", title: "Shutdown period", description: "Close for one or more days", icon: <CalendarOff /> },
  { kind: "holidays", title: "Public holidays", description: "Choose the public holidays you will be closed for", icon: <CalendarDays /> },
  { kind: "hours", title: "Different opening hours", description: "Open late or close early", icon: <Clock /> },
];

/** Compact picker for what the customer wants to add. The caller opens the matching dialog from `onChoose`. */
export function AddArrangementsModal({ guided = false, isOpen, onClose, onChoose }: { guided?: boolean; isOpen: boolean; onClose: () => void; onChoose: (kind: Kind) => void }) {
  return (
    <Modal isOpen={isOpen} onOpenChange={(open) => !open && onClose()} size="lg" title={guided ? "When will you be away?" : "Add arrangements"} description={guided ? "Step 1 of 3 · Choose the type of dates you want to add." : "What would you like to set up?"}>
      <ul className="flex flex-col gap-2.5">
        {OPTIONS.map((o) => (
          <li key={o.kind}>
            <AriaButton
              onPress={() => {
                onChoose(o.kind);
                onClose();
              }}
              className="group flex w-full cursor-default items-center gap-4 rounded-md bg-surface p-4 text-left outline-none ring-1 ring-inset ring-line transition-[box-shadow,background] data-hovered:bg-subtle data-pressed:bg-muted data-focus-visible:shadow-[inset_0_0_0_1.5px_var(--color-accent),var(--shadow-focus)]"
            >
              <span className="flex size-10 shrink-0 items-center justify-center rounded-[10px] bg-subtle text-fg-secondary group-data-hovered:text-accent [&_svg]:size-5">{o.icon}</span>
              <span className="min-w-0 flex-1">
                <span className="block text-base font-medium text-fg">{o.title}</span>
                <span className="mt-0.5 block text-sm leading-snug text-fg-secondary">{o.description}</span>
              </span>
              <ChevronRight className="size-4 shrink-0 text-fg-muted" aria-hidden />
            </AriaButton>
          </li>
        ))}
      </ul>
    </Modal>
  );
}
