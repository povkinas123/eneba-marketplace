import { cva, type VariantProps } from "class-variance-authority";
import type { ReactNode } from "react";
import { cn } from "./cn";
import { Price, type PriceProps } from "./price";

const offerRowStyles = cva(
  "flex flex-wrap items-center justify-between gap-x-6 gap-y-3 rounded-card border p-4 text-foreground",
  {
    variants: {
      variant: {
        default: "border-border bg-surface",
        featured: "border-primary bg-surface-raised",
      },
    },
    defaultVariants: { variant: "default" },
  },
);

export type OfferRowProps = VariantProps<typeof offerRowStyles> & {
  seller: string;
  detail?: string;
  ratingLabel?: string;
  price: PriceProps;
  badge?: ReactNode;
  action?: ReactNode;
  className?: string;
};

export function OfferRow({
  seller,
  detail,
  ratingLabel,
  price,
  badge,
  action,
  variant,
  className,
}: OfferRowProps) {
  return (
    <article className={cn(offerRowStyles({ variant }), className)}>
      <div className="min-w-0 space-y-1">
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
          <p className="text-label font-semibold wrap-break-word">{seller}</p>
          {badge != null && <div>{badge}</div>}
        </div>
        {detail && <p className="text-caption text-muted">{detail}</p>}
        {ratingLabel && (
          <p className="text-caption text-muted">{ratingLabel}</p>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Price {...price} />
        {action}
      </div>
    </article>
  );
}
