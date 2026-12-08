import "server-only";

import { cache } from "react";
import { createServerApiClient } from "@/lib/api/server";

export const getProductPage = cache(async (slug: string) => {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) return null;

  const params = { path: { slug } };
  const detailsClient = createServerApiClient({
    tags: ["product:" + slug],
    revalidate: 3600,
  });
  const offersClient = createServerApiClient({
    tags: ["product-offers:" + slug],
    revalidate: 60,
  });
  const [detail, comparison] = await Promise.allSettled([
    detailsClient.GET("/v1/products/{slug}", { params }),
    offersClient.GET("/v1/products/{slug}/offers", { params }),
  ]);

  // An active product with no offers returns 200 with an empty list.
  if (
    (detail.status === "fulfilled" && detail.value.response.status === 404) ||
    (comparison.status === "fulfilled" &&
      comparison.value.response.status === 404)
  ) {
    return null;
  }

  if (
    detail.status === "rejected" ||
    comparison.status === "rejected" ||
    !detail.value.data ||
    !comparison.value.data
  ) {
    // ISR can retain the last successful page and retry regeneration.
    throw new Error("Unable to load the product page");
  }

  return { product: detail.value.data, offers: comparison.value.data.offers };
});
