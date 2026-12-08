import type { components } from "@eneba/api-client";
import {
  createAuthenticatedServerApiClient,
  createServerApiClient,
} from "@/lib/api/server";

const headers = { "Cache-Control": "no-store" };

function problem(status: number, title: string) {
  const body = {
    type: "about:blank",
    status,
    title,
  } satisfies components["schemas"]["ErrorModel"];

  return Response.json(body, {
    status,
    headers: { ...headers, "Content-Type": "application/problem+json" },
  });
}

export async function GET(
  request: Request,
  context: RouteContext<"/api/v1/[...path]">,
) {
  const { path } = await context.params;

  const isHealth = path.length === 1 && path[0] === "healthz";
  const isCatalogFacets =
    path.length === 2 && path[0] === "products" && path[1] === "facets";
  const isSearchSuggest =
    path.length === 2 && path[0] === "search" && path[1] === "suggest";
  const isCart = path.length === 1 && path[0] === "cart";
  if (!isHealth && !isCatalogFacets && !isSearchSuggest && !isCart) {
    return problem(404, "Not Found");
  }

  try {
    if (isCart) {
      const api = await createAuthenticatedServerApiClient(request.headers);
      if (!api) return problem(401, "Sign in to access your cart");
      const { data, response } = await api.GET("/v1/cart", {
        signal: request.signal,
      });
      if (data) return Response.json(data, { headers });
      if (response.status === 401)
        return problem(401, "Sign in to access your cart");
      return problem(503, "Cart data is unavailable");
    }

    const api = createServerApiClient();
    const searchParams = new URL(request.url).searchParams;
    const queryOptions = {
      signal: request.signal,
      // Keep repeat keys and invalid values intact for Huma validation.
      querySerializer: () => searchParams.toString(),
    };
    const { data, error, response } = isHealth
      ? await api.GET("/v1/healthz", { signal: request.signal })
      : isCatalogFacets
        ? await api.GET("/v1/products/facets", queryOptions)
        : await api.GET("/v1/search/suggest", {
            ...queryOptions,
            params: { query: { q: searchParams.get("q") ?? "" } },
          });

    if (response.ok && data) {
      return Response.json(data, { headers });
    }
    if (!isHealth && response.status === 422 && error) {
      return Response.json(error, {
        status: response.status,
        headers: { ...headers, "Content-Type": "application/problem+json" },
      });
    }

    return problem(502, "Bad Gateway");
  } catch (error) {
    if (error instanceof DOMException && error.name === "TimeoutError") {
      return problem(504, "Gateway Timeout");
    }

    return problem(502, "Bad Gateway");
  }
}
