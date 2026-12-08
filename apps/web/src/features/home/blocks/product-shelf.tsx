import type { components } from "@eneba/api-client";
import { Badge } from "@repo/components/badge";
import { ProductCard } from "@repo/components/product-card";
import { productPath } from "@/lib/product-path";

type ShelfProduct =
  components["schemas"]["BestsellersBlock"]["products"][number] & {
    msrp_cents?: number | null;
    released_on?: string;
  };

const shelfLayout =
  "grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4";
// Release dates are calendar days. Parsing YYYY-MM-DD anchors them at UTC midnight.
const releaseDateFormatter = new Intl.DateTimeFormat("en-US", {
  dateStyle: "medium",
  timeZone: "UTC",
});

export function ProductShelf({ products }: { products: ShelfProduct[] }) {
  return (
    <ul className={shelfLayout} data-home-block-state="ready">
      {products.map((product) => {
        const currency = new Intl.NumberFormat("en-US", {
          style: "currency",
          currency: product.currency,
        });
        const msrp =
          product.msrp_cents != null && product.msrp_cents > product.price_cents
            ? currency.format(product.msrp_cents / 100)
            : undefined;

        return (
          <li key={product.slug} className="min-w-0">
            <ProductCard
              title={product.name}
              href={productPath(product.slug)}
              platform={product.platform}
              region={product.region}
              image={
                product.image_url
                  ? { src: product.image_url, alt: "" }
                  : undefined
              }
              price={{ amount: currency.format(product.price_cents / 100) }}
              badge={
                msrp ? (
                  <Badge tone="discount">MSRP {msrp}</Badge>
                ) : product.released_on ? (
                  <Badge>
                    <time dateTime={product.released_on}>
                      {releaseDateFormatter.format(
                        new Date(product.released_on),
                      )}
                    </time>
                  </Badge>
                ) : undefined
              }
            />
          </li>
        );
      })}
    </ul>
  );
}

export function ProductShelfSkeleton({ detail }: { detail?: boolean }) {
  return (
    <div
      aria-hidden="true"
      data-home-block-state="loading"
      className={shelfLayout}
    >
      {[0, 1, 2, 3].map((item) => (
        <div
          key={item}
          className="overflow-hidden rounded-card border border-border bg-surface motion-safe:animate-pulse"
        >
          <div className="aspect-[8/5] bg-surface-raised" />
          <div className="grid gap-3 p-4">
            {detail && (
              <div className="h-4 w-16 rounded-pill bg-surface-raised" />
            )}
            <div className="h-5 w-full rounded-control bg-surface-raised" />
            <div className="h-4 w-20 rounded-control bg-surface-raised" />
          </div>
        </div>
      ))}
    </div>
  );
}
