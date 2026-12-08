import { Badge } from "@repo/components/badge";
import { Button } from "@repo/components/button";
import { OfferRow } from "@repo/components/offer-row";
import type { ReactNode } from "react";
import type { ProductOffer } from "./catalog-types";
import { formatPrice } from "./format";
import { bestProductOffer } from "./product-offers";

const counts = new Intl.NumberFormat("en-US");
const ratings = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });

export function OfferList({
  offers,
  selectedOfferId,
  pending = false,
  status,
  onChooseOffer,
}: {
  offers: readonly ProductOffer[];
  selectedOfferId?: string;
  pending?: boolean;
  status?: ReactNode;
  onChooseOffer?: (offer: ProductOffer) => void;
}) {
  const featuredOffer = bestProductOffer(offers);

  return (
    <section
      id="seller-offers"
      aria-labelledby="seller-offers-title"
      className="grid scroll-mt-5 gap-4"
    >
      <div className="space-y-1">
        <h2 id="seller-offers-title" className="text-title font-bold">
          Seller offers
        </h2>
        {onChooseOffer && (
          <p className="text-body text-muted" role="status">
            {status}
          </p>
        )}
      </div>
      {offers.length ? (
        <ul className="grid gap-3">
          {offers.map((offer) => {
            const featured = offer.id === featuredOffer?.id;
            const available = offer.stock > 0;
            const stockLabel = available
              ? `${counts.format(offer.stock)} in stock`
              : "Out of stock";
            const salesLabel = `${counts.format(offer.seller.sales)} ${offer.seller.sales === 1 ? "sale" : "sales"}`;
            const ratingLabel =
              offer.seller.rating === null
                ? "Not rated"
                : `Rated ${ratings.format(offer.seller.rating)} out of 5`;

            return (
              <li
                key={offer.id}
                data-offer-id={offer.id}
                data-seller-slug={offer.seller.slug}
                data-selected={
                  offer.id === selectedOfferId ? "true" : undefined
                }
              >
                <OfferRow
                  className="flex-col items-stretch sm:flex-row sm:items-center"
                  seller={offer.seller.name}
                  detail={`${salesLabel} · ${stockLabel}`}
                  ratingLabel={ratingLabel}
                  price={{ amount: formatPrice(offer.price_cents) }}
                  variant={featured ? "featured" : "default"}
                  badge={
                    featured ? (
                      <Badge tone="accent">Best offer</Badge>
                    ) : undefined
                  }
                  action={
                    onChooseOffer && (
                      <Button
                        type="button"
                        variant={featured ? "primary" : "secondary"}
                        aria-label={`Add to cart from ${offer.seller.name}`}
                        disabled={!available || pending}
                        onClick={() => {
                          onChooseOffer(offer);
                        }}
                      >
                        Add to cart
                      </Button>
                    )
                  }
                />
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="rounded-card border border-border bg-surface p-4 text-body text-muted">
          No seller offers are available for this product.
        </p>
      )}
    </section>
  );
}
