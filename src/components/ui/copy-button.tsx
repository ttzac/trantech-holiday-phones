"use client";

import { Check, Copy } from "lucide-react";
import { useState } from "react";
import { Button } from "./button";

/** Copies text to the clipboard and confirms inline. Used heavily in the technician workspace. */
export function CopyButton({ text, label = "Copy", copiedLabel = "Copied", size = "xs", onCopied }: { text: string; label?: string; copiedLabel?: string; size?: "2xs" | "xs" | "sm"; onCopied?: () => void }) {
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);
  return (
    <Button
      size={size}
      leadingIcon={copied ? <Check aria-hidden /> : <Copy aria-hidden />}
      onPress={async () => {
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
      <span aria-live="polite">{failed ? "Copy failed — select the text" : copied ? copiedLabel : label}</span>
    </Button>
  );
}
