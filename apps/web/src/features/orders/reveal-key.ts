"use server";

import { createAuthenticatedServerApiClient } from "@/lib/api/server";
import { getAuthSession } from "@/lib/auth/server";
import { parseUuid } from "@/lib/uuid";

type RevealResult =
  | { status: "revealed"; code: string }
  | { status: "not-found" | "signed-out" | "unavailable" };

export async function revealKey(id: string): Promise<RevealResult> {
  const keyId = parseUuid(id);
  if (!keyId) return { status: "not-found" };

  try {
    if (!(await getAuthSession())) return { status: "signed-out" };
    const api = await createAuthenticatedServerApiClient();
    if (!api) return { status: "signed-out" };

    const { data, response } = await api.POST("/v1/me/keys/{keyId}/reveal", {
      params: { path: { keyId } },
    });
    if (data) return { status: "revealed", code: data.code };
    if (response.status === 404) return { status: "not-found" };
    if (response.status === 401) return { status: "signed-out" };
    return { status: "unavailable" };
  } catch {
    return { status: "unavailable" };
  }
}
