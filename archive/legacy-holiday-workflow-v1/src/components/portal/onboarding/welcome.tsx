"use client";

import { motion, useReducedMotion } from "motion/react";
import { Dialog, Heading, Modal, ModalOverlay } from "react-aria-components";
import { Button } from "@/components/ui/button";
import { Illustration } from "./illustrations";

/**
 * The first thing a new customer sees: one sentence, one obvious button, and a quiet way out.
 * A card in the middle on a computer, a sheet from the bottom on a phone. Closing it any way counts as "explore on my own".
 */
export function Welcome({ isOpen, onShow, onSkip }: { isOpen: boolean; onShow: () => void; onSkip: () => void }) {
  const reduce = useReducedMotion() ?? false;
  const rise = (delay: number) => (reduce ? { initial: false as const } : { initial: { opacity: 0, y: 10 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.4, delay, ease: [0.32, 0.72, 0, 1] as [number, number, number, number] } });
  return (
    <ModalOverlay isOpen={isOpen} onOpenChange={(o) => !o && onSkip()} isDismissable className="overlay-motion fixed inset-0 z-50 flex items-end justify-center bg-inverse/30 backdrop-blur-[1px] sm:items-center sm:p-4 print:hidden">
      <Modal className="dialog-motion w-full max-w-[440px] rounded-t-xl bg-surface shadow-popover outline-none sm:rounded-lg">
        <Dialog aria-label="Welcome to Phone Planner" className="flex flex-col gap-5 p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] outline-none sm:p-8">
          <motion.div {...rise(0.05)} className="flex justify-center rounded-md bg-subtle py-4">
            <Illustration kind="calendar" className="h-24 w-auto" />
          </motion.div>
          <motion.div {...rise(0.12)} className="flex flex-col gap-2">
            <Heading slot="title" className="text-3xl font-semibold text-fg">
              Welcome to Phone Planner.
            </Heading>
            <p className="text-lg text-fg-secondary">Let&apos;s get your holiday phone arrangements sorted in a few simple steps.</p>
          </motion.div>
          <motion.div {...rise(0.2)} className="flex flex-col gap-1">
            <Button variant="primary" size="lg" onPress={onShow} autoFocus>
              Show me how
            </Button>
            <Button variant="ghost" size="lg" onPress={onSkip}>
              I&apos;ll explore on my own
            </Button>
          </motion.div>
        </Dialog>
      </Modal>
    </ModalOverlay>
  );
}
