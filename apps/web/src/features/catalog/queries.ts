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
