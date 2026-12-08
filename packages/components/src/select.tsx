"use client";

import { Select as BaseSelect } from "@base-ui/react/select";
import { cn } from "./cn";

export type SelectOption = {
  value: string;
  label: string;
  disabled?: boolean;
};

export type SelectProps = {
  label: string;
  options: readonly SelectOption[];
  value?: string | null;
  defaultValue?: string | null;
  onValueChange?: (value: string | null) => void;
  placeholder?: string;
  disabled?: boolean;
  name?: string;
  className?: string;
};

export function Select({
  label,
  options,
  placeholder,
  className,
  ...props
}: SelectProps) {
  return (
    <BaseSelect.Root<string> {...props} items={options}>
      <div className={cn("grid min-w-0 gap-1", className)}>
        <BaseSelect.Label className="text-label font-semibold text-foreground">
          {label}
        </BaseSelect.Label>
        <BaseSelect.Trigger className="flex min-h-10 w-full min-w-0 items-center justify-between gap-3 rounded-control border border-control bg-surface px-3 text-left text-body text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:cursor-not-allowed disabled:opacity-60">
          <BaseSelect.Value
            placeholder={placeholder}
            className="min-w-0 truncate data-placeholder:text-muted"
          />
          <BaseSelect.Icon aria-hidden="true" className="shrink-0 text-muted">
            <span className="block size-2 -translate-y-0.5 rotate-45 border-r-2 border-b-2" />
          </BaseSelect.Icon>
        </BaseSelect.Trigger>
      </div>
      <BaseSelect.Portal>
        <BaseSelect.Positioner
          className="z-50"
          alignItemWithTrigger={false}
          sideOffset={4}
        >
          <BaseSelect.Popup className="max-h-(--available-height) w-(--anchor-width) overflow-auto rounded-control border border-control bg-surface-raised p-1 text-body text-foreground shadow-overlay">
            <BaseSelect.List>
              {options.map((option) => (
                <BaseSelect.Item
                  key={option.value}
                  value={option.value}
                  disabled={option.disabled}
                  className="flex min-h-8 cursor-default items-center justify-between gap-2 rounded-control px-2 outline-none data-disabled:text-muted data-highlighted:bg-accent data-highlighted:text-accent-foreground"
                >
                  <BaseSelect.ItemText>{option.label}</BaseSelect.ItemText>
                  <BaseSelect.ItemIndicator aria-hidden="true">
                    <span className="mb-0.5 block h-2.5 w-1.5 rotate-45 border-r-2 border-b-2" />
                  </BaseSelect.ItemIndicator>
                </BaseSelect.Item>
              ))}
            </BaseSelect.List>
          </BaseSelect.Popup>
        </BaseSelect.Positioner>
      </BaseSelect.Portal>
    </BaseSelect.Root>
  );
}
