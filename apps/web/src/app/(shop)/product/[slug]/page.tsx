import { Price } from "@repo/components/price";
import Image from "next/image";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { formatPrice } from "@/features/catalog/format";
import { getProduct } from "@/features/catalog/queries";

export default async function ProductPage({
  params,
}: PageProps<"/product/[slug]">) {
  await connection();
  const { slug } = await params;
  const result = await getProduct(slug);

  if (result.status === "missing") notFound();

  return (
    <main className="mx-auto grid w-full max-w-7xl flex-1 content-start gap-6 px-gutter py-6 sm:px-6 sm:py-10">
      {result.status === "ready" ? (
        <article className="grid items-start gap-6 rounded-card border border-border bg-surface p-5 sm:p-8 sm:has-[img]:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]">
          {result.product.image_url && (
            <div className="relative aspect-[8/5] overflow-hidden rounded-card bg-surface-raised">
              <Image
                src={result.product.image_url}
                alt=""
                unoptimized
                fill
                sizes="(min-width: 640px) 320px, 100vw"
                className="object-cover"
              />
            </div>
          )}
          <div className="grid gap-3">
            <h1 className="text-display font-bold wrap-break-word">
              {result.product.name}
            </h1>
            <p className="text-body text-muted">
              {result.product.platform} · {result.product.region}
            </p>
            {result.product.price_cents === null ? (
              <p className="text-label font-semibold">Sold out</p>
            ) : (
              <Price
                amount={formatPrice(result.product.price_cents)}
                prefix="From"
              />
            )}
          </div>
        </article>
      ) : (
        <>
          <h1 className="text-display font-bold">Product</h1>
          <p role="status" className="text-body text-muted">
            This product is temporarily unavailable.
          </p>
        </>
      )}
    </main>
  );
}
