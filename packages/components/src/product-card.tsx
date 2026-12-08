import { cva, type VariantProps } from "class-variance-authority";
import { useId, type ReactNode } from "react";
import { cn } from "./cn";
import { Price, type PriceProps } from "./price";

const cardStyles = cva(
  "flex h-full min-w-0 flex-col rounded-card border border-border bg-surface text-foreground shadow-card",
  {
    variants: {
      variant: {
        default: "",
        "sold-out": "bg-surface-raised",
      },
      layout: {
        default: "",
        compact:
          "relative hover:border-control focus-within:ring-2 focus-within:ring-focus",
      },
    },
    defaultVariants: { variant: "default", layout: "default" },
  },
);

const headingTags = { 2: "h2", 3: "h3", 4: "h4" } as const;

export type ProductCardProps = VariantProps<typeof cardStyles> & {
  title: string;
  headingLevel?: keyof typeof headingTags;
  href?: string;
  image?: { src: string; alt: string };
  platform?: string;
  region?: string;
  badge?: ReactNode;
  price?: PriceProps;
  statusLabel?: string;
  actions?: ReactNode;
  className?: string;
};

export function ProductCard({
  title,
  headingLevel = 3,
  href,
  image,
  platform,
  region,
  badge,
  price,
  statusLabel = "Sold out",
  actions,
  variant,
  layout,
  className,
}: ProductCardProps) {
  const titleId = useId();
  const Heading = headingTags[headingLevel];
  const productDetails = [platform, region].filter(Boolean).join(" · ");
  const compact = layout === "compact";

  return (
    <article
      aria-labelledby={titleId}
      className={cn(cardStyles({ variant, layout }), className)}
    >
      <div className="relative aspect-[8/5] overflow-hidden rounded-t-card bg-surface-raised">
        {image ? (
          <img
            src={image.src}
            alt={image.alt}
            loading="lazy"
            decoding="async"
            className="h-full w-full object-cover"
          />
        ) : (
          <div
            aria-hidden="true"
            className="h-full bg-linear-to-br from-accent to-surface-raised"
          />
        )}
        {compact && badge != null && (
          <div className="absolute bottom-2 left-2">{badge}</div>
        )}
      </div>
      <div
        className={cn(
          "flex grow flex-col items-start gap-2",
          compact ? "p-2.5 sm:p-4" : "p-4",
        )}
      >
        {!compact && badge != null && <div>{badge}</div>}
        <Heading
          id={titleId}
          className={cn(
            "font-bold wrap-break-word",
            compact ? "text-sm leading-snug sm:text-body" : "text-title",
          )}
        >
          {href ? (
            <a
              href={href}
              className={cn(
                "rounded-control underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus",
                compact &&
                  actions == null &&
                  "after:absolute after:inset-0 after:content-['']",
              )}
            >
              {title}
            </a>
          ) : (
            title
          )}
        </Heading>
        {productDetails && (
          <p className="text-caption text-muted">{productDetails}</p>
        )}
        <div className="mt-auto flex flex-wrap items-baseline gap-2 pt-2">
          {variant === "sold-out" ? (
            <span className="text-label font-semibold text-muted">
              {statusLabel}
            </span>
          ) : (
            price && <Price {...price} />
          )}
        </div>
        {actions != null && (
          <div className="flex w-full flex-wrap gap-2">{actions}</div>
        )}
      </div>
    </article>
  );
}
