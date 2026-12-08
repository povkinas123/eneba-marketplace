// @vitest-environment node

import { createHmac } from "node:crypto";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { sendOrderDelivered } from "@/lib/email/sender";

import { POST } from "./route";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/email/sender", () => ({ sendOrderDelivered: vi.fn() }));

const secret = "local-test-signing-secret-for-email-only";
const orderId = "3067d40b-a7be-4b48-aebe-438cc2914ee3";
const email = "customer@example.test";
const payload = JSON.stringify({
  template: "order-delivered",
  to: email,
  orderId,
});
const path = "/api/internal/email";
const endpoint = `http://localhost${path}`;

function signedRequest(
  body: string,
  timestamp = Math.floor(Date.now() / 1000),
  signedBody = body,
) {
  const signature = createHmac("sha256", secret)
    .update(`POST\n${path}\n${String(timestamp)}\n${signedBody}`)
    .digest("hex");
  return new Request(endpoint, {
    method: "POST",
    body,
    headers: {
      "Content-Type": "application/json",
      "X-Email-Timestamp": String(timestamp),
      "X-Email-Signature": `v1=${signature}`,
    },
  });
}

describe("internal email route", () => {
  beforeEach(() => {
    vi.stubEnv("DEMO_AUTH_WITHOUT_EMAIL", undefined);
    vi.stubEnv("EMAIL_HMAC_SECRET", secret);
    vi.mocked(sendOrderDelivered).mockReset();
  });

  afterEach(() => vi.unstubAllEnvs());

  it("authenticates and sends an order email", async () => {
    const response = await POST(signedRequest(payload));
    expect(response.status).toBe(204);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(sendOrderDelivered).toHaveBeenCalledExactlyOnceWith(email, orderId);
  });

  it("does not send an order email in demo mode even with a valid signature", async () => {
    vi.stubEnv("DEMO_AUTH_WITHOUT_EMAIL", "true");
    vi.stubEnv("VERCEL_ENV", "production");

    const response = await POST(signedRequest(payload));
    expect(response.status).toBe(404);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(sendOrderDelivered).not.toHaveBeenCalled();
  });

  it("rejects stale signatures and modified bodies", async () => {
    const stale = Math.floor(Date.now() / 1000) - 301;
    expect((await POST(signedRequest(payload, stale))).status).toBe(401);
    expect(
      (await POST(signedRequest(payload + " ", undefined, payload))).status,
    ).toBe(401);
    expect(sendOrderDelivered).not.toHaveBeenCalled();
  });

  it("rejects unsigned, oversized, and wrong-template requests", async () => {
    expect(
      (await POST(new Request(endpoint, { method: "POST", body: payload })))
        .status,
    ).toBe(401);
    expect((await POST(signedRequest(" ".repeat(8193)))).status).toBe(413);
    expect(
      (
        await POST(
          signedRequest(payload.replace("order-delivered", "reset-password")),
        )
      ).status,
    ).toBe(400);
    expect(sendOrderDelivered).not.toHaveBeenCalled();
  });
});
