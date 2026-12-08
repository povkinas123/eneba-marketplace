"use client";

import { Combobox as BaseCombobox } from "@base-ui/react/combobox";
import type { ReactNode } from "react";

export type ComboboxOption = {
  value: string;
  label: string;
  displayLabel?: ReactNode;
  description?: string;
};

export type ComboboxProps = {
  label: string;
  inputName?: string;
  placeholder?: string;
  maxLength?: number;
  query: string;
  options: readonly ComboboxOption[];
  open: boolean;
  status?: string;
  onQueryChange: (query: string) => void;
  onOpenChange: (open: boolean) => void;
  onOptionSelect: (option: ComboboxOption) => void;
};

export function Combobox({
  label,
  inputName,
  placeholder,
  maxLength,
  query,
  options,
  open,
  status,
  onQueryChange,
  onOpenChange,
  onOptionSelect,
}: ComboboxProps) {
  return (
    <BaseCombobox.Root<ComboboxOption>
      items={options}
      filter={null}
      autoHighlight={false}
      modal={false}
      inputValue={query}
      open={open}
      value={null}
      itemToStringLabel={(option) => option.label}
      isItemEqualToValue={(option, value) => option.value === value.value}
      onInputValueChange={(nextQuery, { reason }) => {
        if (reason === "input-change") {
          onQueryChange(nextQuery);
        }
      }}
      onOpenChange={(nextOpen, { reason }) => {
        if (reason !== "input-change") onOpenChange(nextOpen);
      }}
      onValueChange={(option) => {
        if (option) onOptionSelect(option);
      }}
    >
      <div className="min-w-0 flex-1">
        <BaseCombobox.Input
          aria-label={label}
          name={inputName}
          type="search"
          enterKeyHint="search"
          autoComplete="off"
          maxLength={maxLength}
          placeholder={placeholder}
          onBlur={() => {
            if (open) onOpenChange(false);
          }}
          className="min-h-10 w-full rounded-control border border-control bg-surface-raised px-3 text-body text-foreground placeholder:text-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
        />
      </div>
      {open && (
        <BaseCombobox.Portal>
          <BaseCombobox.Positioner
            className="z-50"
            align="start"
            sideOffset={6}
          >
            {/* Base UI's Popup uses modal focus management for an external input. */}
            <div className="grid max-h-(--available-height) w-(--anchor-width) max-w-(--available-width) overflow-auto rounded-control border border-border bg-surface-raised p-1 text-foreground shadow-overlay">
              <BaseCombobox.Status className="px-3 py-2 text-caption text-muted empty:hidden">
                {status}
              </BaseCombobox.Status>
              <BaseCombobox.List aria-label="Suggestions">
                {(option: ComboboxOption) => (
                  <BaseCombobox.Item
                    key={option.value}
                    value={option}
                    className="grid min-h-10 cursor-pointer gap-0.5 rounded-control px-3 py-2 outline-none data-highlighted:bg-accent data-highlighted:text-accent-foreground"
                  >
                    <span className="text-label font-semibold">
                      {option.displayLabel ?? option.label}
                    </span>
                    {option.description && (
                      <span className="text-caption">{option.description}</span>
                    )}
                  </BaseCombobox.Item>
                )}
              </BaseCombobox.List>
            </div>
          </BaseCombobox.Positioner>
        </BaseCombobox.Portal>
      )}
    </BaseCombobox.Root>
  );
}
