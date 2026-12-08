// @vitest-environment node

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET, POST } from "./route";

const auth = vi.hoisted(() => ({
  identity: vi.fn(),
  list: vi.fn(),
  revoke: vi.fn(),
  handler: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/server", () => ({
  getAuthSession: auth.identity,
  getAuth: () => ({
    $context: Promise.resolve({ internalAdapter: { listSessions: auth.list } }),
    api: { revokeSession: auth.revoke },
    handler: auth.handler,
  }),
}));

const current = "3a9472a1-206b-4ce3-af25-b48b0ea527dc";
const other = "e080b48d-374b-4406-9db6-58f8be4c2b97";
const foreign = "0e0e00a1-6182-4c7e-8537-c35ff31c0093";
const origin = "http://127.0.0.1:3000";
const createdAt = new Date("2026-12-01T10:00:00Z");
const expiresAt = new Date("2026-12-08T10:00:00Z");

function get(path: string) {
  return GET(new Request(`${origin}/api/auth/${path}`));
}

function post(path: string, body: unknown, requestOrigin = origin) {
  return POST(
    new Request(`${origin}/api/auth/${path}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: requestOrigin,
      },
      body: JSON.stringify(body),
    }),
  );
}

describe("account authentication operations", () => {
  beforeEach(() => {
    vi.stubEnv("SITE_ORIGIN", origin);
    vi.resetAllMocks();
    auth.identity.mockResolvedValue({
      user: { id: "shopper" },
      session: { id: current },
    });
    auth.list.mockResolvedValue([
      {
        id: other,
        token: "other-session-token",
        userAgent: "Chrome/111.1 Linux",
        ipAddress: "127.0.0.1",
        createdAt,
        expiresAt,
      },
      {
        id: current,
        token: "current-session-token",
        createdAt,
        expiresAt,
      },
    ]);
    auth.revoke.mockResolvedValue({ status: true });
    auth.handler.mockResolvedValue(Response.json({ status: true }));
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("only returns scoped metadata and marks the current session", async () => {
    const response = await get("account-sessions");
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({
      sessions: [
        {
          id: current,
          deviceLabel: "Unknown browser",
          current: true,
          createdAt: createdAt.toISOString(),
          expiresAt: expiresAt.toISOString(),
        },
        {
          id: other,
          deviceLabel: "Chrome on Linux",
          current: false,
          createdAt: createdAt.toISOString(),
          expiresAt: expiresAt.toISOString(),
        },
      ],
    });
    expect(auth.list).toHaveBeenCalledExactlyOnceWith("shopper", {
      onlyActiveSessions: true,
    });
    expect((await get("list-sessions")).status).toBe(404);
  });

  it("revokes only another owned session by identifier", async () => {
    expect(
      (await post("revoke-account-session", { sessionId: foreign })).status,
    ).toBe(404);
    expect(
      (await post("revoke-account-session", { sessionId: current })).status,
    ).toBe(409);
    expect(auth.revoke).not.toHaveBeenCalled();

    expect(
      (await post("revoke-account-session", { sessionId: other })).status,
    ).toBe(200);
    expect(auth.revoke).toHaveBeenCalledExactlyOnceWith({
      headers: expect.any(Headers) as Headers,
      body: { token: "other-session-token" },
    });

    expect(
      (await post("revoke-session", { token: "other-session-token" })).status,
    ).toBe(404);
  });

  it("requires a verified session and preserves same-origin writes", async () => {
    expect(
      (
        await post(
          "revoke-account-session",
          { sessionId: other },
          "https://foreign.example",
        )
      ).status,
    ).toBe(403);
    auth.identity.mockResolvedValue(null);
    expect((await get("account-sessions")).status).toBe(401);
    expect(
      (await post("revoke-account-session", { sessionId: other })).status,
    ).toBe(401);
    expect((await post("update-user", { name: "Shopper" })).status).toBe(401);
    expect(auth.list).not.toHaveBeenCalled();
    expect(auth.revoke).not.toHaveBeenCalled();
    expect(auth.handler).not.toHaveBeenCalled();
  });

  it("only passes a trimmed valid display name to the profile update", async () => {
    for (const body of [
      { name: "  " },
      { name: "A".repeat(101) },
      { name: "Shopper", image: "https://foreign.example/avatar" },
    ]) {
      expect((await post("update-user", body)).status).toBe(400);
    }
    expect(auth.handler).not.toHaveBeenCalled();

    expect(
      (await post("update-user", { name: "  Local Shopper  " })).status,
    ).toBe(200);
    const forwarded = auth.handler.mock.calls[0]?.[0] as Request | undefined;
    expect(await forwarded?.json()).toEqual({ name: "Local Shopper" });
  });

  it("disables email endpoints in demo mode and leaves credential signup open", async () => {
    vi.stubEnv("DEMO_AUTH_WITHOUT_EMAIL", "true");
    vi.stubEnv("VERCEL_ENV", "production");

    for (const response of [
      await get("verify-email?token=fixture"),
      await get("reset-password/fixture"),
      await post("send-verification-email", {}),
      await post("request-password-reset", {}),
      await post("reset-password", {}),
    ]) {
      expect(response.status).toBe(404);
      expect(response.headers.get("cache-control")).toBe("no-store");
    }
    expect(auth.handler).not.toHaveBeenCalled();
    expect((await post("sign-up/email", {})).status).toBe(200);
    expect(auth.handler).toHaveBeenCalledOnce();

    vi.stubEnv("DEMO_AUTH_WITHOUT_EMAIL", "false");
    expect((await get("verify-email?token=fixture")).status).toBe(200);
  });

  it("reports the persisted verification state after demo credential sign-in", async () => {
    vi.stubEnv("DEMO_AUTH_WITHOUT_EMAIL", "true");
    vi.stubEnv("VERCEL_ENV", "production");
    auth.handler.mockResolvedValueOnce(
      Response.json({
        token: "fixture-token",
        user: { id: "shopper", emailVerified: false },
      }),
    );

    const response = await post("sign-in/email", {});
    expect(await response.json()).toEqual({
      user: { id: "shopper", emailVerified: true },
    });
  });
});
