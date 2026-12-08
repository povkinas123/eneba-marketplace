import "server-only";

import { createApiClient } from "@eneba/api-client";

type ApiCacheOptions = {
  tags: string[];
  revalidate: number;
};

export function createServerApiClient(cacheOptions?: ApiCacheOptions) {
  return createApiClient({
    baseUrl: process.env.API_ORIGIN ?? "http://127.0.0.1:8080",
    fetch(request) {
      return fetch(request, {
        cache: cacheOptions ? "force-cache" : "no-store",
        next: cacheOptions,
        redirect: "error",
        signal: AbortSignal.any([request.signal, AbortSignal.timeout(5_000)]),
      });
    },
  });
}
