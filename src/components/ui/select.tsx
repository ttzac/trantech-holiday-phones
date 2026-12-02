"use client";

import { Check, ChevronsUpDown } from "lucide-react";
import { useState } from "react";
import { Button, ListBox, ListBoxItem, Popover, Select as AriaSelect, SelectValue, type Key } from "react-aria-components";
import { cx } from "./index";

export type SelectOption = { value: string; label: string };

// React Aria treats keys as identities; an empty string is a legitimate form value here
// ("All states", "Unassigned"), so give it a key that can't collide with real values.
const NONE = "\u0000none";
const toKey = (v: string): Key => (v === "" ? NONE : v);
const fromKey = (k: Key | null): string => (k == null || k === NONE ? "" : String(k));

/**
 * Drop-in for `<select className="control">`: same `name`/`defaultValue` form behaviour (the value
 * posts through a hidden input), with an animated listbox instead of the operating system's menu.
 * Pair with `<Field htmlFor={id}>`; clicking the label opens it.
 */
export function Select({
  id,
  name,
  options,
  value,
  defaultValue,
  onChange,
  disabled,
  size = "md",
  className,
  ...rest
}: {
  id?: string;
  name?: string;
  options: SelectOption[];
  value?: string;
  defaultValue?: string;
  onChange?: (value: string) => void;
  disabled?: boolean;
  size?: "sm" | "md";
  className?: string;
  "aria-label"?: string;
}) {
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
      isDisabled={disabled}
      className={cx("group/select min-w-0", className)}
    >
      {name && <input type="hidden" name={name} value={current} disabled={disabled} />}
      <Button
        id={id}
        className={cx(
          "control-group cursor-default justify-between gap-2 text-left outline-none group-data-[open]/select:border-accent-ink group-data-[open]/select:shadow-[0_0_0_3px_rgb(0_181_239/0.22)]",
          size === "sm" ? "min-h-8 h-8 pl-2.5 pr-2 text-[13px]" : "pl-3 pr-2.5",
        )}
      >
        <SelectValue className="min-w-0 flex-1 truncate data-[placeholder]:text-subtle" />
        <ChevronsUpDown size={14} strokeWidth={1.75} aria-hidden className="shrink-0 text-subtle transition-colors group-data-[open]/select:text-ink" />
      </Button>
      <Popover placement="bottom start" offset={4} className="overlay min-w-[var(--trigger-width)] max-w-[min(420px,calc(100vw-32px))]">
        <ListBox className="max-h-[min(320px,var(--visual-viewport-height,100vh))] overflow-y-auto p-1 outline-none">
          {options.map((o) => (
            <ListBoxItem
              key={toKey(o.value)}
              id={toKey(o.value)}
              textValue={o.label}
              className={({ isFocused, isSelected, isDisabled }) =>
                cx(
                  "flex cursor-default items-center gap-2 rounded-[6px] py-1.5 pl-2 pr-3 text-[13px] outline-none transition-colors duration-100",
                  isFocused ? "bg-sunken text-ink" : "text-ink-2",
                  isSelected && "font-medium text-ink",
                  isDisabled && "opacity-50",
                )
              }
            >
              {({ isSelected }) => (
                <>
                  <Check size={14} strokeWidth={2} aria-hidden className={cx("shrink-0 text-brand transition-opacity duration-150", isSelected ? "opacity-100" : "opacity-0")} />
                  <span className="truncate">{o.label}</span>
                </>
              )}
            </ListBoxItem>
          ))}
        </ListBox>
      </Popover>
    </AriaSelect>
  );
}
