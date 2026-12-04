"use client";

import type { ReactNode } from "react";
import { Link as AriaLink, type LinkProps as AriaLinkProps } from "react-aria-components";
import { buttonClass, type ButtonStyleProps } from "./button-styles";

export interface ButtonLinkProps extends Omit<AriaLinkProps, "className" | "children"> {
  variant?: ButtonStyleProps["variant"];
  size?: ButtonStyleProps["size"];
  leadingIcon?: ReactNode;
  trailingIcon?: ReactNode;
  iconOnly?: boolean;
  className?: string;
  children?: ReactNode;
}

/** A link that looks like a <Button>. Navigates through the app router (see Providers). */
export function ButtonLink({ variant = "secondary", size = "md", leadingIcon, trailingIcon, iconOnly, className, children, ...props }: ButtonLinkProps) {
  return (
    <AriaLink {...props} className={buttonClass({ variant, size, leadingIcon, trailingIcon, iconOnly, className })}>
      {leadingIcon}
      {children}
      {!iconOnly && trailingIcon}
    </AriaLink>
  );
}
