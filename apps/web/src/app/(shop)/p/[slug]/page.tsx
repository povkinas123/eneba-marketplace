import type { Metadata } from "next";
import { notFound } from "next/navigation";
import {
  ProductDetails,
  ProductMoreDetails,
} from "@/features/catalog/product-details";
import { OfferList } from "@/features/catalog/offer-list";
import {
  productJsonLd,
  productMetadata,
} from "@/features/catalog/product-metadata";
import { bestProductOffer } from "@/features/catalog/product-offers";
import { getProductPage } from "@/features/catalog/product-queries";
import { isCatalogPreview } from "@/lib/deployment";
import { ProductOfferActions } from "./product-offer-actions";

export const revalidate = 60;

export function generateStaticParams() {
  return [];
}

export async function generateMetadata({
  params,
}: PageProps<"/p/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const page = await getProductPage(slug);
  if (!page) notFound();
  return productMetadata(page.product);
}

export default async function ProductPage({ params }: PageProps<"/p/[slug]">) {
  const { slug } = await params;
  const page = await getProductPage(slug);
  if (!page) notFound();
  const preview = isCatalogPreview();

  return (
    <main className="mx-auto grid w-full max-w-7xl flex-1 content-start gap-8 px-gutter py-6 sm:px-6 sm:py-10">
      {!preview && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: productJsonLd(page.product, page.offers),
          }}
        />
      )}
      <ProductDetails
        product={page.product}
        featuredOffer={bestProductOffer(page.offers)}
      />
      {preview ? (
        <OfferList offers={page.offers} />
      ) : (
        <ProductOfferActions offers={page.offers} />
      )}
      <ProductMoreDetails product={page.product} />
    </main>
  );
}
