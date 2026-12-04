"use client";

import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { CircleCheck, CircleX, X } from "lucide-react";
import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { StatusBadge } from "@/components/ui/status-badge";
import type { Tone } from "@/lib/labels";
import type { RequestStatusView } from "@/lib/staff/workflow";
import { cx } from "@/utils/cx";

/** Shared motion presets (seconds). Transform and opacity only; all collapse to instant under prefers-reduced-motion. */
export const DURATION = { hover: 0.12, press: 0.09, menu: 0.18, tabs: 0.2, dialog: 0.22, layout: 0.25 } as const;
export const EASE = [0.32, 0.72, 0, 1] as const;

export function useMotionDuration(seconds: number) {
  const reduce = useReducedMotion();
  return reduce ? 0 : seconds;
}

const DOT: Record<Tone, string> = {
  neutral: "bg-fg-muted",
  info: "bg-info",
  progress: "bg-accent",
  success: "bg-success",
  warning: "bg-warning",
  danger: "bg-error",
};

/**
 * The one status shown for a request. `dot` is the compact list form, `badge` the detail form.
 * Colour is never the only signal: the label is always there.
 */
export function RequestStatus({ status, variant = "badge", className }: { status: RequestStatusView; variant?: "dot" | "badge"; className?: string }) {
  if (variant === "dot") {
    return (
      <span className={cx("inline-flex items-center gap-1.5 text-sm text-fg-secondary", className)}>
        <span aria-hidden className={cx("size-1.5 shrink-0 rounded-full", DOT[status.tone])} />
        <span className="truncate">{status.label}</span>
      </span>
    );
  }
  return (
    <span className={cx("inline-flex flex-wrap items-center gap-2", className)}>
      <StatusBadge tone={status.tone}>{status.label}</StatusBadge>
      {status.detail && <span className="text-sm text-fg-muted">{status.detail}</span>}
    </span>
  );
}

export { Badge };

/* ── Toasts ─────────────────────────────────────────────────────────────── */

type Toast = { id: number; tone: "success" | "error"; text: string };
const ToastContext = createContext<{ show: (tone: Toast["tone"], text: string) => void }>({ show: () => {} });
export const useToast = () => useContext(ToastContext);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const next = useRef(0);
  const reduce = useReducedMotion();
  const dismiss = useCallback((id: number) => setToasts((t) => t.filter((x) => x.id !== id)), []);
  const show = useCallback(
    (tone: Toast["tone"], text: string) => {
      const id = ++next.current;
      setToasts((t) => [...t.slice(-2), { id, tone, text }]);
      window.setTimeout(() => dismiss(id), tone === "error" ? 9000 : 4500);
    },
    [dismiss],
  );
  const value = useMemo(() => ({ show }), [show]);
  return (
    <ToastContext.Provider value={value}>
      {children}
      <div aria-live="polite" role="status" className="pointer-events-none fixed inset-x-3 bottom-24 z-[60] flex flex-col items-end gap-2 sm:inset-x-auto sm:right-6">
        <AnimatePresence initial={false}>
          {toasts.map((t) => (
            <motion.div
              key={t.id}
              layout={!reduce}
              initial={{ opacity: 0, y: reduce ? 0 : 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: reduce ? 0 : 4 }}
              transition={{ duration: reduce ? 0 : DURATION.menu, ease: EASE }}
              className={cx(
                "pointer-events-auto flex w-full max-w-sm items-start gap-2.5 rounded-md border bg-surface p-3 text-base shadow-popover sm:w-auto",
                t.tone === "error" ? "border-error-border" : "border-success-border",
              )}
            >
              {t.tone === "error" ? <CircleX aria-hidden className="mt-0.5 size-4 shrink-0 text-error" /> : <CircleCheck aria-hidden className="mt-0.5 size-4 shrink-0 text-success" />}
              <p className="min-w-0 flex-1 text-fg">{t.text}</p>
              <button type="button" aria-label="Dismiss" onClick={() => dismiss(t.id)} className="rounded-xs p-0.5 text-fg-muted outline-none hover:text-fg focus-visible:shadow-focus">
                <X aria-hidden className="size-3.5" />
              </button>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </ToastContext.Provider>
  );
}

/* ── Inbox ↔ detail signalling ──────────────────────────────────────────── */

export const REQUEST_CHANGED_EVENT = "ttpp:request-changed";
export type RequestChange = { id: string; implementationStatus: string; responseStatus: string; assignedName: string | null };
