"use client";

import { Loader2 } from "lucide-react";
import type { ReactNode } from "react";
import { Button as AriaButton, type ButtonProps as AriaButtonProps } from "react-aria-components";
import { buttonClass, type ButtonSize, type ButtonStyleProps, type ButtonVariant } from "./button-styles";

export type { ButtonSize, ButtonVariant };

export interface ButtonProps extends Omit<AriaButtonProps, "className" | "children">, Omit<ButtonStyleProps, "children"> {
  children?: ReactNode;
}

export function Button({ variant = "secondary", size = "md", leadingIcon, trailingIcon, iconOnly, isPending, className, children, ...props }: ButtonProps) {
  return (
    <AriaButton {...props} isPending={isPending} className={buttonClass({ variant, size, leadingIcon, trailingIcon, iconOnly, className })}>
      {isPending ? <Loader2 className="animate-spin" aria-hidden /> : leadingIcon}
      {iconOnly ? (isPending ? null : children) : children}
      {!iconOnly && trailingIcon}
    </AriaButton>
  );
}
