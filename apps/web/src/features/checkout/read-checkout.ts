import "server-only";

import { notFound, redirect } from "next/navigation";
import { createAuthenticatedServerApiClient } from "@/lib/api/server";
import { authPath } from "@/lib/auth/return-to";
import { getAuthSession } from "@/lib/auth/server";
import { checkoutCompletePath } from "@/lib/checkout-paths";
import type { CheckoutAttempt, CheckoutReview } from "./types";

export async function readCheckoutReview(): Promise<CheckoutReview | null> {
  const signIn = authPath("/sign-in", "/checkout");
  if (!(await getAuthSession())) redirect(signIn);

  const result = await (async () => {
    const api = await createAuthenticatedServerApiClient();
    return api ? await api.GET("/v1/checkout/current") : null;
  })().catch(() => undefined);

  if (result === null || result?.response.status === 401) redirect(signIn);
  return result?.data ?? null;
}

export async function readCheckoutAttempt(
  attemptId: string,
): Promise<CheckoutAttempt | null> {
  const signIn = authPath("/sign-in", checkoutCompletePath(attemptId));
  if (!(await getAuthSession())) redirect(signIn);

  const result = await (async () => {
    const api = await createAuthenticatedServerApiClient();
    return api
      ? await api.GET("/v1/checkout/{attemptId}", {
          params: { path: { attemptId } },
        })
      : null;
  })().catch(() => undefined);

  if (result === null || result?.response.status === 401) redirect(signIn);
  if (result?.response.status === 404) notFound();
  return result?.data ?? null;
}
