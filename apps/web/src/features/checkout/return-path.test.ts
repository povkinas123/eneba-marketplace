import { describe, expect, it } from "vitest";
import { cleanCheckoutReturnPath } from "@/lib/checkout-paths";

const attempt = "2816caa7-b303-491b-99d8-a53f2e387b6e";

describe("checkout return path", () => {
  it("keeps the canonical attempt ID and removes all provider parameters", () => {
    const query = new URLSearchParams({
      attempt: attempt.toUpperCase(),
      payment_intent: "pi_example",
      payment_intent_client_secret: "test-value",
      redirect_status: "succeeded",
    });
    expect(cleanCheckoutReturnPath(query)).toBe(
      `/checkout/complete?attempt=${attempt}`,
    );
  });

  it.each([
    "redirect_status=succeeded",
    "attempt=https%3A%2F%2Fexample.com",
    `attempt=${attempt}&attempt=${attempt}`,
  ])("rejects ambiguous or invalid checkout IDs", (query) => {
    expect(cleanCheckoutReturnPath(new URLSearchParams(query))).toBe(
      "/checkout/complete",
    );
  });
});
