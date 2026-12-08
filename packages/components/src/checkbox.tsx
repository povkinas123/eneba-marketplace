"use client";

import { Checkbox as BaseCheckbox } from "@base-ui/react/checkbox";
import { cn } from "./cn";

export type CheckboxProps = {
  label: string;
  checked?: boolean;
  defaultChecked?: boolean;
  onCheckedChange?: (checked: boolean) => void;
  indeterminate?: boolean;
  disabled?: boolean;
  name?: string;
  value?: string;
  className?: string;
};

export function Checkbox({ label, className, ...props }: CheckboxProps) {
  return (
    <label
      className={cn(
        "flex min-h-8 items-center gap-3 text-body text-foreground",
        props.disabled ? "cursor-not-allowed text-muted" : "cursor-pointer",
        className,
      )}
    >
      <BaseCheckbox.Root
        {...props}
        className="grid size-5 shrink-0 place-items-center rounded-control border border-control bg-surface text-primary-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus data-checked:bg-primary data-indeterminate:bg-primary"
      >
        <BaseCheckbox.Indicator className="group grid place-items-center">
          <span
            aria-hidden="true"
            className="mb-0.5 h-2.5 w-1.5 rotate-45 border-r-2 border-b-2 group-data-indeterminate:hidden"
          />
          <span
            aria-hidden="true"
            className="hidden w-2.5 border-t-2 group-data-indeterminate:block"
          />
        </BaseCheckbox.Indicator>
      </BaseCheckbox.Root>
      {label}
    </label>
  );
}
