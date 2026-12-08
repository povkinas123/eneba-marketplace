// @vitest-environment node

import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  GET as getAuthRoute,
  POST as postAuthRoute,
} from "@/app/api/auth/[...all]/route";
import { POST as postEmail } from "@/app/api/internal/email/route";
import { GET as getProxyRoute } from "@/app/api/v1/[...path]/route";
import { addToCart, mergeGuestCart, quoteCart } from "@/features/cart/actions";
import { getApiToken, getAuth, getAuthSession } from "@/lib/auth/server";
import { proxy } from "@/proxy";

const api = vi.hoisted(() => ({
  publicClient: vi.fn(),
  authenticatedClient: vi.fn(),
  get: vi.fn<
    (path: string) => Promise<{ data: { total: number }; response: Response }>
  >(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/api/server", () => ({
  createAuthenticatedServerApiClient: api.authenticatedClient,
  createServerApiClient: api.publicClient,
}));
vi.mock("@/lib/email/sender", () => ({
  sendAuthEmail: vi.fn(),
  sendOrderDelivered: vi.fn(),
}));

const origin = "https://preview.example.test";
const attempt = "31af8b49-95ca-4fdc-b4b2-e92769133739";

function proxyRead(...path: string[]) {
  const request = new Request(`${origin}/api/v1/${path.join("/")}`);
  return getProxyRoute(request, { params: Promise.resolve({ path }) });
}

describe("catalog previews", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("VERCEL_ENV", "preview");
    vi.stubEnv("BETTER_AUTH_SECRET", undefined);
    vi.stubEnv("DATABASE_URL", undefined);
  });
  afterEach(() => vi.unstubAllEnvs());

  it.each([
    "/account/keys",
    "/auth/complete",
    "/cart",
    "/checkout",
    "/checkout/complete",
    "/forgot-password",
    "/reset-password",
    "/sign-in",
    "/sign-up",
    "/verify-email",
  ])("returns an uncached 404 for %s", (path) => {
    const response = proxy(new NextRequest(origin + path));
    expect(response.status).toBe(404);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("location")).toBeNull();
  });

  it("keeps the normal sign-in and guest cart routes outside preview", () => {
    vi.stubEnv("VERCEL_ENV", "production");
    expect(proxy(new NextRequest(origin + "/cart")).status).toBe(200);
    expect(proxy(new NextRequest(origin + "/sign-in")).status).toBe(200);
    const account = proxy(new NextRequest(origin + "/account"));
    expect(account.status).toBe(307);
    expect(account.headers.get("location")).toBe(
      origin + "/sign-in?returnTo=%2Faccount",
    );
  });

  it("blocks direct auth, email, cart, and checkout requests", async () => {
    const responses = await Promise.all([
      getAuthRoute(new Request(origin + "/api/auth/jwks")),
      postAuthRoute(
        new Request(origin + "/api/auth/sign-up/email", { method: "POST" }),
      ),
      postEmail(
        new Request(origin + "/api/internal/email", { method: "POST" }),
      ),
      proxyRead("cart"),
      proxyRead("checkout", attempt),
    ]);

    for (const response of responses) {
      expect(response.status).toBe(404);
      expect(response.headers.get("cache-control")).toBe("no-store");
    }

    expect(api.authenticatedClient).not.toHaveBeenCalled();
    expect(api.publicClient).not.toHaveBeenCalled();
  });

  it("bypasses auth initialization and guest cart work on direct calls", async () => {
    expect(() => getAuth()).toThrow("Auth is disabled in catalog previews");
    await expect(getAuthSession()).resolves.toBeNull();
    await expect(getApiToken()).resolves.toBeNull();
    await expect(quoteCart([])).resolves.toMatchObject({ status: "error" });
    await expect(
      addToCart([], { offerId: attempt, quantity: 1 }),
    ).resolves.toMatchObject({ status: "error" });
    await expect(mergeGuestCart("", attempt)).resolves.toMatchObject({
      status: "rejected",
    });

    expect(api.authenticatedClient).not.toHaveBeenCalled();
    expect(api.publicClient).not.toHaveBeenCalled();
  });

  it("still dispatches public catalog reads through the typed proxy", async () => {
    api.publicClient.mockReturnValue({ GET: api.get });
    api.get.mockResolvedValue({
      data: { total: 1 },
      response: new Response(),
    });

    const response = await proxyRead("products", "facets");
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ total: 1 });
    expect(api.get.mock.calls.map(([operation]) => operation)).toEqual([
      "/v1/products/facets",
    ]);
  });
});
