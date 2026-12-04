"use client";

import { createContext, useContext, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { Button, type ButtonProps } from "./button";

/** Forms that submit by hand (ActionForm) report their pending state here; `<form action>` uses useFormStatus. */
export const FormPendingContext = createContext(false);

export interface SubmitButtonProps extends Omit<ButtonProps, "type" | "isPending" | "children"> {
  children: ReactNode;
  /** Shown while the surrounding form is submitting. */
  pendingLabel?: string;
}

/** Submit button that reads its pending state from the surrounding `<form action>`. */
export function SubmitButton({ children, pendingLabel, variant = "primary", ...props }: SubmitButtonProps) {
  const { pending: formPending } = useFormStatus();
  const manualPending = useContext(FormPendingContext);
  const pending = formPending || manualPending;
  return (
    <Button {...props} variant={variant} type="submit" isPending={pending}>
      {pending ? (pendingLabel ?? "Saving…") : children}
    </Button>
  );
}
