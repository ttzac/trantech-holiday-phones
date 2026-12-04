"use client";

import { Check, ChevronDown } from "lucide-react";
import { useState, type ReactNode } from "react";
import {
  Button as AriaButton,
  ListBox,
  ListBoxItem,
  Popover,
  Select as AriaSelect,
  SelectValue,
  type Key,
} from "react-aria-components";
import { cx } from "@/utils/cx";
import { Description, ErrorMessage, Label, fieldBase } from "./field";

export type SelectOption = { value: string; label: string };

// React Aria treats keys as identities; an empty string is a legitimate form value here
// ("All states", "Unassigned"), so give it a key that can't collide with real values.
const NONE = "\u0000none";
const toKey = (v: string): Key => (v === "" ? NONE : v);
const fromKey = (k: Key | null): string => (k == null || k === NONE ? "" : String(k));

export interface SelectProps {
  label?: string;
  description?: string;
  errorMessage?: string;
  /** Posts the value with the surrounding form (through a hidden input). */
  name?: string;
  options: SelectOption[];
  value?: string;
  defaultValue?: string;
  onChange?: (value: string) => void;
  isDisabled?: boolean;
  isRequired?: boolean;
  /** Icon shown before the value. */
  icon?: ReactNode;
  /** `sm` is a 32px control for filter bars. */
  size?: "sm" | "md";
  className?: string;
  "aria-label"?: string;
}

/** Single-value dropdown. Take `options`; clicking the label opens it. */
export function Select({ label, description, errorMessage, name, options, value, defaultValue, onChange, isDisabled, isRequired, icon, size = "md", className, ...rest }: SelectProps) {
  const [inner, setInner] = useState(defaultValue ?? options[0]?.value ?? "");
  const current = value ?? inner;
  return (
    <AriaSelect
      aria-label={rest["aria-label"]}
      selectedKey={toKey(current)}
      onSelectionChange={(k) => {
        const v = fromKey(k);
        setInner(v);
        onChange?.(v);
      }}
      isDisabled={isDisabled}
      isRequired={isRequired}
      isInvalid={(errorMessage ? true : undefined)}
      className={cx("group flex min-w-0 flex-col gap-2.5", className)}
    >
      {name && <input type="hidden" name={name} value={current} disabled={isDisabled} />}
      {label && <Label>{label}</Label>}
      <AriaButton
        className={cx(
          fieldBase,
          "flex cursor-default items-center gap-2.5 px-3.5 text-left [&>svg:first-child]:size-[18px] [&>svg:first-child]:shrink-0 [&>svg:first-child]:text-fg-muted",
          size === "sm" ? "h-8 text-base" : "h-11",
          "data-focus-visible:border-accent data-focus-visible:shadow-focus group-data-open:border-accent group-data-open:shadow-focus",
        )}
      >
        {icon}
        <SelectValue className="flex-1 truncate data-placeholder:text-fg-muted" />
        <ChevronDown aria-hidden className="size-4 shrink-0 text-fg-muted transition-transform group-data-open:rotate-180" />
      </AriaButton>
      {description && !errorMessage && <Description>{description}</Description>}
      <ErrorMessage>{errorMessage}</ErrorMessage>
      <Popover offset={6} className="w-(--trigger-width) min-w-40 rounded-md bg-surface p-1 shadow-popover outline-none">
        <ListBox className="max-h-72 overflow-auto outline-none">
          {options.map((o) => (
            <ListBoxItem
              key={toKey(o.value)}
              id={toKey(o.value)}
              textValue={o.label}
              className="group/item flex h-10 cursor-default items-center gap-2 rounded-sm px-3 text-base text-fg outline-none data-focused:bg-muted data-disabled:text-fg-disabled"
            >
              <span className="flex-1 truncate">{o.label}</span>
              <Check aria-hidden className="hidden size-4 text-accent group-data-selected/item:block" />
            </ListBoxItem>
          ))}
        </ListBox>
      </Popover>
    </AriaSelect>
  );
}
