import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { submitSignIn } from "./helpers/auth";
import { postgres } from "./helpers/postgres";

test.use({ trace: "off", screenshot: "off", video: "off" });
test.skip(
  process.env.DEMO_AUTH_WITHOUT_EMAIL !== "true",
  "Requires the email-free demo mode on the web service",
);

test("lets new and existing password accounts sign in without email", async ({
  page,
}) => {
  const email = `demo-${randomUUID()}@example.test`;
  const password = `Demo-${randomUUID()}`;

  await page.goto("/sign-up");
  await page.getByLabel("Name", { exact: true }).fill("Demo Shopper");
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(
    page.getByText("You can now sign in with your email and password."),
  ).toBeVisible();

  const verificationStatus = () =>
    postgres(`SELECT "emailVerified" FROM auth."user" WHERE email = :'email'`, {
      email,
    });
  expect(verificationStatus()).toBe("t");

  // Simulate an existing credential account that was registered before demo mode.
  postgres(
    `UPDATE auth."user" SET "emailVerified" = false WHERE email = :'email'`,
    {
      email,
    },
  );
  await page.getByRole("link", { name: "Back to sign in" }).click();
  await expect(
    page.getByRole("heading", { name: "Sign in", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: /forgot password/i }),
  ).toHaveCount(0);
  const wrongPassword = await page.request.post("/api/auth/sign-in/email", {
    headers: { origin: new URL(page.url()).origin },
    data: { email, password: `Wrong-${randomUUID()}` },
  });
  expect(wrongPassword.status()).toBe(401);
  expect(verificationStatus()).toBe("f");

  await submitSignIn(page, email, password);
  await expect(page).toHaveURL(/\/account$/);
  expect(verificationStatus()).toBe("t");
  expect((await page.request.get("/api/v1/cart")).status()).toBe(200);
});

test("disables verification, password reset, and order email routes", async ({
  request,
  baseURL,
}) => {
  if (!baseURL) throw new Error("Missing test storefront URL");
  for (const path of ["/forgot-password", "/reset-password", "/verify-email"]) {
    expect((await request.get(path)).status()).toBe(404);
  }
  for (const path of [
    "/api/auth/send-verification-email",
    "/api/auth/request-password-reset",
    "/api/internal/email",
  ]) {
    const response = await request.post(path, {
      headers: { origin: new URL(baseURL).origin },
      data: {},
    });
    expect(response.status()).toBe(404);
  }
});
