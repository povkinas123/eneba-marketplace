"use client";

import type { ReactNode } from "react";
import { Checkbox } from "./checkbox";
import { cn } from "./cn";
import { Disclosure } from "./disclosure";

export type FilterOption = {
  value: string;
  label: string;
  count?: number;
  disabled?: boolean;
};

export type FilterGroup = {
  id: string;
  label: string;
  options: readonly FilterOption[];
};

export type FiltersProps = {
  groups: readonly FilterGroup[];
  selected: Readonly<Record<string, readonly string[]>>;
  onSelectionChange: (groupId: string, value: string, checked: boolean) => void;
  sort?: ReactNode;
  priceRange?: ReactNode;
  actions?: ReactNode;
  className?: string;
};

export function Filters({
  groups,
  selected,
  onSelectionChange,
  sort,
  priceRange,
  actions,
  className,
}: FiltersProps) {
  return (
    <aside
      aria-label="Filters"
      className={cn(
        "grid min-w-0 gap-4 rounded-card border border-border bg-surface p-4 text-foreground",
        className,
      )}
    >
      {sort}
      {priceRange}
      {groups.length > 0 && (
        <div>
          {groups.map((group) => (
            <Disclosure key={group.id} label={group.label} defaultOpen>
              <fieldset>
                <legend className="sr-only">{group.label}</legend>
                {group.options.map((option) => (
                  <Checkbox
                    key={option.value}
                    label={option.label}
                    count={option.count}
                    checked={
                      selected[group.id]?.includes(option.value) ?? false
                    }
                    disabled={option.disabled}
                    onCheckedChange={(checked) => {
                      onSelectionChange(group.id, option.value, checked);
                    }}
                  />
                ))}
              </fieldset>
            </Disclosure>
          ))}
        </div>
      )}
      {actions}
    </aside>
  );
}
