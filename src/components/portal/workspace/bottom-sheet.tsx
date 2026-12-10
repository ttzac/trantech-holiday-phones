"use client";

import type { ReactNode } from "react";
import { Dialog, Modal as AriaModal, ModalOverlay } from "react-aria-components";

/**
 * A real bottom sheet for phones: anchored to the bottom edge, at most ~75% of the screen so the calendar stays
 * visible above it. The content supplies the single close control (the details panel's own clear button).
 */
export function BottomSheet({ isOpen, onClose, label, children }: { isOpen: boolean; onClose: () => void; label: string; children: ReactNode }) {
  return (
    <ModalOverlay isOpen={isOpen} onOpenChange={(o) => !o && onClose()} isDismissable className="overlay-motion fixed inset-0 z-50 flex items-end lg:items-stretch lg:justify-end bg-inverse/30 backdrop-blur-[1px]">
      <AriaModal className="dialog-motion flex max-h-[75dvh] w-full flex-col rounded-t-xl lg:max-h-dvh lg:max-w-[400px] lg:rounded-none bg-surface shadow-popover outline-none">
        <Dialog aria-label={label} className="flex min-h-0 flex-1 flex-col outline-none">
          <div aria-hidden className="lg:hidden mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-line" />
          <div className="min-h-0 flex-1 overflow-y-auto p-4 lg:p-6 pb-[max(1rem,env(safe-area-inset-bottom))]">{children}</div>
        </Dialog>
      </AriaModal>
    </ModalOverlay>
  );
}
