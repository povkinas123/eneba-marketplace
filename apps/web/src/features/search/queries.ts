import "server-only";

import type { paths } from "@eneba/api-client";
import { createServerApiClient } from "@/lib/api/server";

type SearchQuery = paths["/v1/search"]["get"]["parameters"]["query"];

export async function searchProducts(query: SearchQuery) {
  try {
    const { data } = await createServerApiClient().GET("/v1/search", {
      params: { query },
    });
    return data ?? null;
  } catch {
    return null;
  }
}
