"use client";

import { useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { Textarea } from "@/components/ui/textarea";

/** Confirm something consequential. Optional reason (recorded in history). Closes only when the action succeeds. */
export function ConfirmActionDialog({
  isOpen,
  onOpenChange,
  title,
  description,
  confirmLabel,
  tone = "primary",
  reason,
  onConfirm,
}: {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  confirmLabel: string;
  tone?: "primary" | "danger";
  reason?: { label: string; required?: boolean; placeholder?: string };
  /** Resolve to an error message to keep the dialog open, or null when done. */
  onConfirm: (reason: string) => Promise<string | null>;
}) {
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const tooShort = Boolean(reason?.required && text.trim().length < 3);

  async function submit() {
    if (pending || tooShort) return;
    setPending(true);
    setError(null);
    const err = await onConfirm(text.trim());
    setPending(false);
    if (err) setError(err);
    else {
      setText("");
      onOpenChange(false);
    }
  }

  return (
    <Modal
      isOpen={isOpen}
      onOpenChange={(o) => {
        if (pending) return;
        if (!o) {
          setError(null);
          setText("");
        }
        onOpenChange(o);
      }}
      title={title}
      isKeyboardDismissDisabled={pending}
      footer={(close) => (
        <>
          <Button variant="secondary" onPress={close} isDisabled={pending}>
            Not now
          </Button>
          <Button variant={tone === "danger" ? "danger" : "primary"} isPending={pending} isDisabled={tooShort} onPress={submit}>
            {confirmLabel}
          </Button>
        </>
      )}
    >
      <div className="flex flex-col gap-4">
        <p className="text-base text-fg-secondary">{description}</p>
        {reason && <Textarea label={reason.label} value={text} onChange={setText} rows={3} isRequired={reason.required} placeholder={reason.placeholder} />}
        {error && <Alert tone="error" size="sm" title={error} />}
      </div>
    </Modal>
  );
}
