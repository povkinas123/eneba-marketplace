"use client";

import { Button as BaseButton } from "@base-ui/react/button";
import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";
import { cn } from "./cn";

const buttonStyles = cva(
  "inline-flex shrink-0 items-center justify-center gap-2 rounded-control border text-label font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:cursor-not-allowed disabled:opacity-60",
  {
    variants: {
      variant: {
        primary:
          "border-transparent bg-primary text-primary-foreground enabled:hover:bg-primary-hover enabled:active:bg-primary-active",
        secondary:
          "border-control bg-surface-raised text-foreground enabled:hover:bg-surface enabled:active:bg-surface",
        ghost:
          "border-transparent bg-transparent text-foreground enabled:hover:bg-surface-raised enabled:active:bg-surface-raised",
      },
      size: {
        sm: "min-h-8 px-3",
        md: "min-h-10 px-4",
        lg: "min-h-12 px-5",
      },
    },
    defaultVariants: {
      variant: "primary",
      size: "md",
    },
  },
);

export type ButtonProps = ComponentProps<"button"> &
  VariantProps<typeof buttonStyles>;

export function Button({
  variant,
  size,
  type = "button",
  className,
  ...props
}: ButtonProps) {
  return (
    <BaseButton
      {...props}
      type={type}
      className={cn(buttonStyles({ variant, size }), className)}
    />
  );
}
