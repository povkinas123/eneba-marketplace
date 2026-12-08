import "server-only";

import { createApiClient } from "@eneba/api-client";
import { getApiToken } from "@/lib/auth/server";

type ApiCacheOptions = {
  tags: string[];
  revalidate: number;
};

function createClient(cacheOptions?: ApiCacheOptions, token?: string) {
  return createApiClient({
    baseUrl: process.env.API_ORIGIN ?? "http://127.0.0.1:8080",
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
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

export function createServerApiClient(cacheOptions?: ApiCacheOptions) {
  return createClient(cacheOptions);
}

export async function createAuthenticatedServerApiClient(
  requestHeaders?: Headers,
) {
  const token = await getApiToken(requestHeaders);
  return token ? createClient(undefined, token) : null;
}
