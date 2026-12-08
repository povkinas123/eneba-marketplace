import { Badge } from "@repo/components/badge";
import { Disclosure } from "@repo/components/disclosure";
import { Price } from "@repo/components/price";
import { ProductGallery } from "@repo/components/product-gallery";
import { productImageUrl } from "@/lib/product-image";
import type { ProductDetail, ProductOffer } from "./catalog-types";
import { formatPrice } from "./format";

export function ProductDetails({
  product,
  featuredOffer,
}: {
  product: ProductDetail;
  featuredOffer?: ProductOffer;
}) {
  const imageUrl = productImageUrl(product);
  const images =
    product.gallery.length > 0
      ? product.gallery
      : imageUrl
        ? [{ url: imageUrl, alt: `${product.name} cover art` }]
        : [];
  const region = product.regions.length
    ? product.regions.map(({ label }) => label).join(", ")
    : product.region;

  return (
    <section
      aria-labelledby="product-name"
      className="grid gap-5 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)] lg:grid-rows-[auto_1fr] lg:gap-x-8"
    >
      <header className="grid content-start gap-3 lg:col-start-2">
        <h1
          id="product-name"
          className="wrap-break-word text-display font-bold"
        >
          {product.name}
        </h1>
        <div className="flex flex-wrap gap-2">
          <Badge tone="accent">{product.platform}</Badge>
          {product.type === "gift_card" && <Badge>Gift card</Badge>}
        </div>
      </header>
      <ProductGallery
        images={images}
        label={`Artwork for ${product.name}`}
        className="lg:col-start-1 lg:row-span-2 lg:row-start-1"
      />
      <div className="grid content-start gap-4 lg:col-start-2">
        <section
          aria-labelledby="product-compatibility"
          className="grid gap-3 rounded-card border border-border bg-surface p-4 sm:p-5"
        >
          <h2 id="product-compatibility" className="text-title font-bold">
            Platform and region
          </h2>
          <dl className="grid grid-cols-2 gap-3">
            <div className="min-w-0">
              <dt className="text-caption text-muted">Platform</dt>
              <dd className="wrap-break-word text-body font-semibold">
                {product.platform}
              </dd>
            </div>
            <div className="min-w-0">
              <dt className="text-caption text-muted">Activation region</dt>
              <dd className="wrap-break-word text-body font-semibold">
                {region}
              </dd>
            </div>
          </dl>
        </section>
        <section
          aria-labelledby="featured-offer"
          className="grid gap-3 rounded-card border border-border bg-surface-raised p-4 shadow-card sm:p-5"
        >
          <h2 id="featured-offer" className="text-title font-bold">
            Featured offer
          </h2>
          {featuredOffer ? (
            <>
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="wrap-break-word text-body">
                  {featuredOffer.seller.name}
                </p>
                <Price amount={formatPrice(featuredOffer.price_cents)} />
              </div>
              <a
                href="#seller-offers"
                className="w-fit rounded-control text-label font-semibold text-foreground underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
              >
                Compare seller offers
              </a>
            </>
          ) : (
            <p className="text-body text-muted">Sold out</p>
          )}
        </section>
      </div>
    </section>
  );
}

export function ProductMoreDetails({ product }: { product: ProductDetail }) {
  return (
    <div className="grid gap-4 md:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)] md:gap-6">
      <section
        aria-labelledby="product-description"
        className="grid content-start gap-4 rounded-card border border-border bg-surface p-4 sm:p-5"
      >
        <h2 id="product-description" className="text-title font-bold">
          About this product
        </h2>
        <p className="wrap-break-word whitespace-pre-line text-body text-muted">
          {product.description ?? "Description unavailable."}
        </p>
        {product.genres.length > 0 && (
          <div className="grid gap-2">
            <h3 className="text-label font-semibold">Genres</h3>
            <ul className="flex flex-wrap gap-2">
              {product.genres.map((genre) => (
                <li key={genre.code}>
                  <Badge>{genre.label}</Badge>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>
      <section
        aria-labelledby="product-activation"
        className="grid content-start gap-4 rounded-card border border-border bg-surface p-4 sm:p-5"
      >
        <h2 id="product-activation" className="text-title font-bold">
          How to activate
        </h2>
        {product.activation_steps.length ? (
          <Disclosure label="Activation steps" defaultOpen className="border-0">
            <ol className="list-decimal space-y-2 ps-5 text-body text-muted">
              {product.activation_steps.map((step, index) => (
                <li
                  key={`${String(index)}:${step}`}
                  className="wrap-break-word ps-1"
                >
                  {step}
                </li>
              ))}
            </ol>
          </Disclosure>
        ) : (
          <p className="text-body text-muted">
            Activation instructions unavailable.
          </p>
        )}
      </section>
    </div>
  );
}
