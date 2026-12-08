import type { paths } from "@eneba/api-client";

export type CheckoutReview =
  paths["/v1/checkout/current"]["get"]["responses"][200]["content"]["application/json"];
export type CheckoutStart =
  paths["/v1/checkout"]["post"]["requestBody"]["content"]["application/json"];
export type CheckoutStarted =
  paths["/v1/checkout"]["post"]["responses"][200]["content"]["application/json"];
export type CheckoutAttempt =
  paths["/v1/checkout/{attemptId}"]["get"]["responses"][200]["content"]["application/json"];

export type FakeOutcome = "succeeded" | "declined";

type CheckoutProblem = "signed-out" | "not-found" | "changed" | "unavailable";

export type CheckoutActionResult<T> =
  { ok: true; data: T } | { ok: false; problem: CheckoutProblem };

export function checkoutProblem(status: number): CheckoutProblem {
  switch (status) {
    case 401:
      return "signed-out";
    case 404:
      return "not-found";
    case 409:
    case 422:
      return "changed";
    default:
      return "unavailable";
  }
}
