import { Badge } from "@repo/components/badge";
import { Pagination, type PaginationLink } from "@repo/components/pagination";
import { ProductCard } from "@repo/components/product-card";
import { productPath } from "@/lib/product-path";
import {
  catalogHref,
  clearCatalogFilters,
  maxPage,
  searchCatalogHref,
  type CatalogState,
} from "./catalog-state";
import type { CatalogProductPage } from "./catalog-types";
import { formatPrice } from "./format";
import { resultsGrid } from "./store-skeleton";

const linkClasses =
  "w-fit rounded-control text-label font-semibold text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus";

export function StoreResults({
  page,
  state,
  searchQuery,
}: {
  page: CatalogProductPage;
  state: CatalogState;
  searchQuery?: string;
}) {
  const { products, total } = page;
  const last = Math.min(maxPage, Math.ceil(total / page.page_size));
  const listingHref = (next: CatalogState) =>
    searchQuery === undefined
      ? catalogHref("/store", next)
      : searchCatalogHref("/search", { ...next, q: searchQuery });
  const pageHref = (number: number) => listingHref({ ...state, page: number });

  return (
    <section aria-labelledby="store-results-heading" className="grid gap-4">
      <h2 id="store-results-heading" className="sr-only">
        Catalog
      </h2>
      {products.length ? (
        <ul className={resultsGrid}>
          {products.map((product) => (
            <li
              key={product.slug}
              className="min-w-0"
              data-store-product={product.slug}
            >
              <ProductCard
                layout={searchQuery === undefined ? "compact" : "default"}
                title={product.name}
                href={productPath(product.slug)}
                platform={product.platform}
                region={product.region}
                image={
                  product.image_url
                    ? { src: product.image_url, alt: "" }
                    : undefined
                }
                badge={
                  product.type === "gift_card" ? (
                    <Badge
                      tone={searchQuery === undefined ? "accent" : "neutral"}
                    >
                      Gift card
                    </Badge>
                  ) : undefined
                }
                price={
                  product.price_cents === null
                    ? undefined
                    : {
                        amount: formatPrice(product.price_cents),
                        prefix: "From",
                      }
                }
                variant={product.price_cents === null ? "sold-out" : "default"}
              />
            </li>
          ))}
        </ul>
      ) : (
        <div className="grid gap-3 rounded-card border border-border bg-surface px-5 py-8">
          <h3 className="text-title font-bold">
            {total > 0 ? "This page has no products" : "No products found"}
          </h3>
          {total > 0 ? (
            <a href={pageHref(1)} className={linkClasses}>
              Go to the first page
            </a>
          ) : (
            <>
              <p className="text-body text-muted">Try widening your filters.</p>
              <a
                href={listingHref({
                  ...state,
                  ...clearCatalogFilters,
                  page: 1,
                })}
                className={linkClasses}
              >
                Clear filters
              </a>
            </>
          )}
        </div>
      )}
      <Pagination links={paginationLinks(page.page, last, pageHref)} />
    </section>
  );
}

function paginationLinks(
  page: number,
  last: number,
  href: (page: number) => string,
): PaginationLink[] {
  if (last < 2 || page > last) return [];
  const visible = new Set([1, page - 1, page, page + 1, last]);
  const links = [...visible]
    .filter((index) => index >= 1 && index <= last)
    .sort((a, b) => a - b)
    .map((index): PaginationLink => ({
      label: String(index),
      ariaLabel: `Page ${String(index)}`,
      href: href(index),
      current: index === page,
    }));
  if (page > 1) links.unshift({ label: "Previous", href: href(page - 1) });
  if (page < last) links.push({ label: "Next", href: href(page + 1) });
  return links;
}
