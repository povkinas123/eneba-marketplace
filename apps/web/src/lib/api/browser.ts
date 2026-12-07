import "client-only";

import { createApiClient } from "@eneba/api-client";

export function createBrowserApiClient() {
  return createApiClient({ baseUrl: `${window.location.origin}/api` });
}
