import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "./cn";

const amountStyles = cva("font-bold text-foreground tabular-nums", {
  variants: {
    size: {
      compact: "text-body",
      default: "text-title",
    },
  },
  defaultVariants: { size: "default" },
});

export type PriceProps = VariantProps<typeof amountStyles> & {
  amount: string;
  previousAmount?: string;
  prefix?: string;
  className?: string;
};

export function Price({
  amount,
  previousAmount,
  prefix,
  size,
  className,
}: PriceProps) {
  return (
    <span
      className={cn("inline-flex flex-wrap items-baseline gap-x-2", className)}
    >
      {prefix && <span className="text-caption text-muted">{prefix}</span>}
      <span className={amountStyles({ size })}>{amount}</span>
      {previousAmount && (
        <s className="text-caption text-muted tabular-nums">
          <span className="sr-only">Previous price </span>
          {previousAmount}
        </s>
      )}
    </span>
  );
}
