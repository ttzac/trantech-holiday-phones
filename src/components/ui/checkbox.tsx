"use client";

import { Check, Minus } from "lucide-react";
import type { ReactNode } from "react";
import { Checkbox as AriaCheckbox, type CheckboxProps as AriaCheckboxProps } from "react-aria-components";
import { cx } from "@/utils/cx";
import { ErrorMessage } from "./field";

export interface CheckboxProps extends Omit<AriaCheckboxProps, "children" | "className"> {
  children?: ReactNode;
  className?: string;
  /** Shown under the box and marks it invalid. */
  errorMessage?: string;
}

/** 16px checkbox, radius 4. Checked and indeterminate fill with accent. */
export function Checkbox({ children, className, errorMessage, ...props }: CheckboxProps) {
  return (
    <AriaCheckbox {...props} isInvalid={props.isInvalid ?? (errorMessage ? true : undefined)} className={cx("group flex cursor-default flex-wrap items-center gap-x-3 text-base text-fg data-disabled:text-fg-disabled", className)}>
      {({ isSelected, isIndeterminate, isInvalid }) => (
        <>
          <span
            className={cx(
              "flex size-5 shrink-0 items-center justify-center rounded-xs border border-line-strong bg-surface text-fg-inverse transition-colors",
              "group-data-hovered:border-fg-disabled group-data-focus-visible:shadow-focus",
              (isSelected || isIndeterminate) && "border-accent bg-accent group-data-hovered:border-accent-hover group-data-hovered:bg-accent-hover",
              isInvalid && !isSelected && "border-error",
              "group-data-disabled:border-line group-data-disabled:bg-muted group-data-disabled:text-fg-disabled",
            )}
          >
            {isIndeterminate ? <Minus className="size-3.5" strokeWidth={3} /> : isSelected ? <Check className="size-3.5" strokeWidth={3} /> : null}
          </span>
          {children}
          <div className="basis-full pl-8 pt-1"><ErrorMessage>{errorMessage}</ErrorMessage></div>
        </>
      )}
    </AriaCheckbox>
  );
}
