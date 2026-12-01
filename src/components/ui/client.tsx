"use client";

import { Check, Copy } from "lucide-react";
import { useState, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { buttonClass } from "./index";

export function SubmitButton({ children, pendingLabel, variant = "primary", size = "md", className, name, value, formAction }: { children: ReactNode; pendingLabel?: string; variant?: "primary" | "secondary" | "danger" | "ghost"; size?: "sm" | "md" | "lg"; className?: string; name?: string; value?: string; formAction?: (fd: FormData) => void }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" name={name} value={value} formAction={formAction} disabled={pending} aria-disabled={pending} className={buttonClass(variant, size, className)}>
      {pending ? (pendingLabel ?? "Saving…") : children}
    </button>
  );
}

/** Copies text to the clipboard and confirms inline. Used heavily in the technician workspace. */
export function CopyButton({ text, label = "Copy", copiedLabel = "Copied", size = "sm", onCopied }: { text: string; label?: string; copiedLabel?: string; size?: "sm" | "md"; onCopied?: () => void }) {
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);
  return (
    <button
      type="button"
      className={buttonClass("secondary", size)}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setCopied(true);
          setFailed(false);
          onCopied?.();
          setTimeout(() => setCopied(false), 1600);
        } catch {
          setFailed(true);
        }
      }}
    >
      {copied ? <Check size={14} strokeWidth={1.75} aria-hidden /> : <Copy size={14} strokeWidth={1.75} aria-hidden />}
      <span aria-live="polite">{failed ? "Copy failed — select the text" : copied ? copiedLabel : label}</span>
    </button>
  );
}
