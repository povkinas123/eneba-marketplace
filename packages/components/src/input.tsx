"use client";

import { Input as BaseInput } from "@base-ui/react/input";
import { cva, type VariantProps } from "class-variance-authority";
import { useId, type ComponentProps } from "react";
import { cn } from "./cn";

const inputStyles = cva(
  "w-full min-w-0 rounded-control border border-control bg-surface px-3 text-body text-foreground placeholder:text-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:cursor-not-allowed disabled:opacity-60 aria-invalid:border-danger",
  {
    variants: {
      size: {
        sm: "min-h-8",
        md: "min-h-10",
      },
    },
    defaultVariants: { size: "md" },
  },
);

export type InputProps = Omit<ComponentProps<"input">, "size" | "type"> &
  VariantProps<typeof inputStyles> & {
    label: string;
    description?: string;
    error?: string;
    type?: "text" | "search" | "number";
  };

export function Input({
  id,
  label,
  description,
  error,
  type = "text",
  size,
  className,
  "aria-describedby": ariaDescribedBy,
  "aria-invalid": ariaInvalid,
  ...props
}: InputProps) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const descriptionId = description ? inputId + "-description" : undefined;
  const errorId = error ? inputId + "-error" : undefined;
  const describedBy = [ariaDescribedBy, descriptionId, errorId]
    .filter(Boolean)
    .join(" ");

  return (
    <div className="grid min-w-0 gap-1">
      <label htmlFor={inputId} className="text-label font-semibold">
        {label}
      </label>
      <BaseInput
        {...props}
        id={inputId}
        type={type}
        aria-describedby={describedBy || undefined}
        aria-invalid={error ? true : ariaInvalid}
        className={cn(inputStyles({ size }), className)}
      />
      {description && (
        <p id={descriptionId} className="text-caption text-muted">
          {description}
        </p>
      )}
      {error && (
        <p id={errorId} className="text-caption text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
