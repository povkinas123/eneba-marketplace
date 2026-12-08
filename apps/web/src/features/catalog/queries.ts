import "server-only";

import { createServerApiClient } from "@/lib/api/server";
import { catalogFilterQuery, type CatalogState } from "./catalog-state";

export async function listProducts(state: CatalogState) {
  try {
    const { data } = await createServerApiClient().GET("/v1/products", {
      params: {
        query: {
          ...catalogFilterQuery(state),
          sort: state.sort === "relevance" ? "name_asc" : state.sort,
          page: state.page,
          page_size: state.page_size,
        },
      },
    });
    return data ?? null;
  } catch {
    return null;
  }
}

export async function getProduct(slug: string) {
  try {
    const { data, response } = await createServerApiClient().GET(
      "/v1/products/{slug}",
      { params: { path: { slug } } },
    );
    if (response.status === 404 || response.status === 422) {
      return { status: "missing" } as const;
    }
    if (data) return { status: "ready", product: data } as const;
  } catch {
    // Keep service failures distinct from unavailable product slugs.
  }
  return { status: "unavailable" } as const;
}
