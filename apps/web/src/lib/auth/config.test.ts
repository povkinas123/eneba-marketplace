// @vitest-environment node

import { betterAuth } from "better-auth";
import { memoryAdapter } from "better-auth/adapters/memory";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createAuth } from "./config";
import { isDemoAuthWithoutEmail } from "./demo";

vi.mock("server-only", () => ({}));

const credentials = {
  email: "shopper@example.test",
  password: "fixture-password-only",
};
const origin = "http://127.0.0.1:3000";
const name = "Sandbox Shopper";

function demoDatabase() {
  return { user: [], account: [], session: [], verification: [], jwks: [] };
}

function authFixture(
  database: ReturnType<typeof demoDatabase>,
  demoWithoutEmail: boolean,
) {
  const sendEmail = vi.fn<() => Promise<void>>().mockResolvedValue(undefined);
  const { options } = createAuth({ demoWithoutEmail, sendEmail });
  const auth = betterAuth({
    ...options,
    database: memoryAdapter(database),
    rateLimit: { enabled: false },
  });
  return { auth, sendEmail };
}

beforeEach(() => {
  vi.stubEnv("SITE_ORIGIN", origin);
  vi.stubEnv("BETTER_AUTH_SECRET", "a-test-only-auth-signing-secret-for-ci");
  vi.stubEnv("DATABASE_URL", "postgres://example.test/unused");
});

afterEach(() => vi.unstubAllEnvs());

it("only enables demo auth for an explicit flag outside catalog previews", () => {
  vi.stubEnv("VERCEL_ENV", "production");
  vi.stubEnv("DEMO_AUTH_WITHOUT_EMAIL", undefined);
  expect(isDemoAuthWithoutEmail()).toBe(false);

  vi.stubEnv("DEMO_AUTH_WITHOUT_EMAIL", "true");
  expect(isDemoAuthWithoutEmail()).toBe(true);

  vi.stubEnv("VERCEL_ENV", "preview");
  expect(isDemoAuthWithoutEmail()).toBe(false);
});

it("creates a verified demo shopper without emailing or issuing a signup session", async () => {
  const { auth, sendEmail } = authFixture(demoDatabase(), true);
  const signup = await auth.api.signUpEmail({ body: { ...credentials, name } });

  expect(signup.user.emailVerified).toBe(true);
  expect(signup.token).toBeNull();
  expect(sendEmail).not.toHaveBeenCalled();
});

it("verifies an existing unverified shopper only after successful demo password sign-in", async () => {
  const database = demoDatabase();
  const normal = authFixture(database, false);
  const signup = await normal.auth.api.signUpEmail({
    body: { ...credentials, name },
  });
  expect(signup.user.emailVerified).toBe(false);
  await expect(
    normal.auth.api.signInEmail({ body: credentials }),
  ).rejects.toMatchObject({ statusCode: 403 });
  expect(normal.sendEmail).toHaveBeenCalled();

  const demo = authFixture(database, true);
  const replacement = { ...credentials, password: "wrong-fixture-password" };
  await demo.auth.api.signUpEmail({ body: { ...replacement, name } });
  await expect(
    demo.auth.api.signInEmail({ body: replacement }),
  ).rejects.toMatchObject({ statusCode: 401 });
  const { internalAdapter } = await demo.auth.$context;
  expect(
    (await internalAdapter.findUserById(signup.user.id))?.emailVerified,
  ).toBe(false);

  const response = await demo.auth.handler(
    new Request(`${origin}/api/auth/sign-in/email`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: origin },
      body: JSON.stringify(credentials),
    }),
  );
  expect(response.status).toBe(200);
  const cookies = response.headers
    .getSetCookie()
    .map((cookie) => cookie.split(";", 1)[0])
    .join("; ");
  const headers = new Headers({ cookie: cookies });
  const session = await demo.auth.api.getSession({ headers });
  expect(session?.user).toMatchObject({
    id: signup.user.id,
    emailVerified: true,
  });
  expect(demo.sendEmail).not.toHaveBeenCalled();
});
