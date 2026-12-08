import { cva, type VariantProps } from "class-variance-authority";
import type { ReactNode } from "react";
import { cn } from "./cn";

const badgeStyles = cva(
  "inline-flex max-w-full items-center rounded-pill px-2 py-0.5 text-caption font-semibold",
  {
    variants: {
      tone: {
        neutral: "bg-surface-raised text-foreground",
        accent: "bg-accent text-accent-foreground",
        success: "bg-success text-success-foreground",
        discount: "bg-discount text-discount-foreground",
      },
    },
    defaultVariants: { tone: "neutral" },
  },
);

export type BadgeProps = VariantProps<typeof badgeStyles> & {
  children: ReactNode;
  className?: string;
};

export function Badge({ children, tone, className }: BadgeProps) {
  return (
    <span className={cn(badgeStyles({ tone }), className)}>{children}</span>
  );
}
