import "server-only";

import { createApiClient } from "@eneba/api-client";

export function createServerApiClient() {
  return createApiClient({
    baseUrl: process.env.API_ORIGIN ?? "http://127.0.0.1:8080",
    fetch(request) {
      return fetch(request, {
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.any([request.signal, AbortSignal.timeout(5_000)]),
      });
    },
  });
}
