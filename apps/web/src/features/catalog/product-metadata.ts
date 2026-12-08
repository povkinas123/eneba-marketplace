import "server-only";

import type { Metadata } from "next";
import { isCatalogPreview } from "@/lib/deployment";
import { productImageUrl } from "@/lib/product-image";
import { productPath } from "@/lib/product-path";
import type { ProductDetail, ProductOffer } from "./catalog-types";

function siteOrigin() {
  const url = new URL(process.env.SITE_ORIGIN ?? "http://127.0.0.1:3000");
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("SITE_ORIGIN must use HTTP or HTTPS");
  }
  return url.origin;
}

function productUrl(product: ProductDetail) {
  return new URL(productPath(product.slug), siteOrigin()).href;
}

function productImages(product: ProductDetail) {
  const origin = siteOrigin();
  const sources = product.gallery.length
    ? product.gallery.map((image) => image.url)
    : [productImageUrl(product)];
  return sources.flatMap((source) => {
    if (!source) return [];
    try {
      const url = new URL(source, origin);
      return url.protocol === "http:" || url.protocol === "https:"
        ? [url.href]
        : [];
    } catch {
      return [];
    }
  });
}

export function productMetadata(product: ProductDetail): Metadata {
  const title = product.name + " | Eneba Marketplace";
  const description =
    product.description ?? "Compare seller offers for " + product.name + ".";
  if (isCatalogPreview()) return { title, description };

  const url = productUrl(product);
  const images = productImages(product);

  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: {
      type: "website",
      title,
      description,
      url,
      images,
    },
  };
}

export function productJsonLd(product: ProductDetail, offers: ProductOffer[]) {
  const available = offers.filter((offer) => offer.stock > 0);
  const first = available[0];
  const last = available.at(-1);
  const images = productImages(product);
  const data = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: product.name,
    sku: product.slug,
    url: productUrl(product),
    description: product.description ?? undefined,
    image: images.length ? images : undefined,
    offers:
      first && last
        ? {
            "@type": "AggregateOffer",
            lowPrice: (first.price_cents / 100).toFixed(2),
            highPrice: (last.price_cents / 100).toFixed(2),
            priceCurrency: first.currency,
            offerCount: available.length,
            availability: "https://schema.org/InStock",
          }
        : undefined,
  };

  return JSON.stringify(data).replace(/</g, "\\u003c");
}
