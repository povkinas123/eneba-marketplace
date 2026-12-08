"use server";

import { createAuthenticatedServerApiClient } from "@/lib/api/server";
import { authOrigin } from "@/lib/auth/config";
import { getAuthSession } from "@/lib/auth/server";
import { checkoutCompletePath } from "@/lib/checkout-paths";
import { parseUuid } from "@/lib/uuid";
import {
  checkoutProblem,
  type CheckoutActionResult,
  type CheckoutAttempt,
  type CheckoutStart,
  type CheckoutStarted,
} from "./types";

async function checkoutApi() {
  if (!(await getAuthSession())) return null;
  return createAuthenticatedServerApiClient();
}

export async function startCheckout(
  body: CheckoutStart,
): Promise<CheckoutActionResult<CheckoutStarted & { returnUrl: string }>> {
  try {
    if (!parseUuid(body.idempotency_key))
      return { ok: false, problem: "changed" };
    const api = await checkoutApi();
    if (!api) return { ok: false, problem: "signed-out" };

    const { data, response } = await api.POST("/v1/checkout", { body });
    if (!data) return { ok: false, problem: checkoutProblem(response.status) };
    const returnUrl = new URL(
      checkoutCompletePath(data.attempt_id),
      authOrigin(),
    ).href;
    return { ok: true, data: { ...data, returnUrl } };
  } catch {
    return { ok: false, problem: "unavailable" };
  }
}

export async function cancelCheckout(
  id: string,
): Promise<CheckoutActionResult<CheckoutAttempt>> {
  const attemptId = parseUuid(id);
  if (!attemptId) return { ok: false, problem: "not-found" };

  try {
    const api = await checkoutApi();
    if (!api) return { ok: false, problem: "signed-out" };

    const { data, response } = await api.POST(
      "/v1/checkout/{attemptId}/cancel",
      {
        params: { path: { attemptId } },
      },
    );
    return data
      ? { ok: true, data }
      : { ok: false, problem: checkoutProblem(response.status) };
  } catch {
    return { ok: false, problem: "unavailable" };
  }
}

export async function confirmFakeCheckout(
  id: string,
  outcome: unknown,
): Promise<CheckoutActionResult<CheckoutAttempt>> {
  const attemptId = parseUuid(id);
  if (!attemptId) return { ok: false, problem: "not-found" };
  if (outcome !== "succeeded" && outcome !== "declined")
    return { ok: false, problem: "changed" };

  try {
    const api = await checkoutApi();
    if (!api) return { ok: false, problem: "signed-out" };

    const { data, response } = await api.POST(
      "/v1/checkout/{attemptId}/fake-confirm",
      {
        params: { path: { attemptId } },
        body: { outcome },
      },
    );
    return data
      ? { ok: true, data }
      : { ok: false, problem: checkoutProblem(response.status) };
  } catch {
    return { ok: false, problem: "unavailable" };
  }
}
