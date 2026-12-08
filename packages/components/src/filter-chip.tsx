"use client";

import { Button } from "./button";
import { cn } from "./cn";

export type FilterChipProps = {
  label: string;
  onRemove: () => void;
  className?: string;
};

export function FilterChip({ label, onRemove, className }: FilterChipProps) {
  return (
    <Button
      variant="secondary"
      size="sm"
      className={cn(
        "max-w-full rounded-pill text-left wrap-break-word",
        className,
      )}
      aria-label={`Remove ${label}`}
      onClick={onRemove}
    >
      <span className="min-w-0">{label}</span>
      <span aria-hidden="true" className="text-body leading-none">
        ×
      </span>
    </Button>
  );
}
