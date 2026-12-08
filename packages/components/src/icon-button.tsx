"use client";

import { cva, type VariantProps } from "class-variance-authority";
import type { ReactNode } from "react";
import { Button, type ButtonProps } from "./button";
import { cn } from "./cn";

const iconButtonStyles = cva("px-0", {
  variants: {
    size: {
      sm: "size-8",
      md: "size-10",
    },
  },
  defaultVariants: { size: "md" },
});

export type IconButtonProps = Omit<
  ButtonProps,
  "children" | "aria-label" | "variant" | "size"
> &
  VariantProps<typeof iconButtonStyles> & {
    icon: ReactNode;
    label: string;
    variant?: "secondary" | "ghost";
  };

export function IconButton({
  icon,
  label,
  variant = "ghost",
  size = "md",
  className,
  ...props
}: IconButtonProps) {
  return (
    <Button
      {...props}
      variant={variant}
      size={size}
      aria-label={label}
      className={cn(iconButtonStyles({ size }), className)}
    >
      <span aria-hidden="true" className="inline-flex items-center">
        {icon}
      </span>
    </Button>
  );
}
