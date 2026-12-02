"use client";

import { ToggleButton, ToggleButtonGroup } from "react-aria-components";
import { useGlide } from "./glide";
import { cx } from "./index";

/** Two-to-four way switch whose highlight slides to the chosen option. */
export function Segmented<T extends string>({ value, onChange, options, "aria-label": ariaLabel, className }: { value: T; onChange: (value: T) => void; options: { value: T; label: string }[]; "aria-label": string; className?: string }) {
  const indicator = useGlide<HTMLSpanElement>(value);
  return (
    <ToggleButtonGroup
      aria-label={ariaLabel}
      selectionMode="single"
      disallowEmptySelection
      selectedKeys={[value]}
      onSelectionChange={(keys) => {
        const next = [...keys][0];
        if (next != null) onChange(String(next) as T);
      }}
      className={cx("isolate inline-flex rounded-[var(--radius-control)] bg-sunken p-0.5", className)}
    >
      {options.map((o) => (
        <ToggleButton
          key={o.value}
          id={o.value}
          className={({ isSelected, isFocusVisible }) =>
            cx(
              "relative cursor-default rounded-[6px] px-3 py-1 text-[13px] font-medium outline-none transition-colors duration-200",
              isSelected ? "text-ink" : "text-muted hover:text-ink",
              isFocusVisible && "outline-2 outline-offset-1 outline-accent",
            )
          }
        >
          {o.value === value && <span ref={indicator} aria-hidden className="absolute left-0 top-0 -z-10 size-full rounded-[6px] bg-surface shadow-[var(--shadow-hairline)] ring-1 ring-line" />}
          {o.label}
        </ToggleButton>
      ))}
    </ToggleButtonGroup>
  );
}
