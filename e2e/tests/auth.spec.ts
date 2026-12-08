import { createHmac, randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";

const mailpit = process.env.MAILPIT_BASE_URL ?? "http://127.0.0.1:8025";
const guestCartKey = "eneba:cart";

type MailSearch = { messages: { ID: string; Subject: string }[] };
type Mail = { Text: string };

async function mailText(to: string, subject: string) {
  const search = new URL("/api/v1/search", mailpit);
  search.searchParams.set("query", `to:${to}`);
  let messageId: string | undefined;
  await expect
    .poll(
      async () => {
        const response = await fetch(search);
        if (!response.ok) return false;
        const { messages } = (await response.json()) as MailSearch;
        messageId = messages.find((message) => message.Subject === subject)?.ID;
        return Boolean(messageId);
      },
      { message: "Expected matching message in Mailpit", timeout: 15_000 },
    )
    .toBe(true);
  if (!messageId) throw new Error("Missing Mailpit message");
  const response = await fetch(
    new URL(`/api/v1/message/${encodeURIComponent(messageId)}`, mailpit),
  );
  if (!response.ok) throw new Error("Could not retrieve Mailpit message");
  return ((await response.json()) as Mail).Text;
}

async function followAuthLink(page: Page, message: string, path: RegExp) {
  const origin = new URL(page.url()).origin;
  for (const match of message.matchAll(/https?:\/\/[^\s<>\[\]()]+/g)) {
    const url = new URL(match[0]);
    if (url.origin === origin && path.test(url.pathname)) {
      try {
        await page.goto(url.href);
      } catch {
        throw new Error("Could not open the email link");
      }
      return;
    }
  }
  throw new Error("Missing same-origin authentication link");
}

async function submitSignIn(page: Page, email: string, password: string) {
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
}

async function cartLines(page: Page) {
  const response = await page.request.get("/api/v1/cart", {
    headers: { authorization: "Bearer ignored-client-value" },
  });
  expect(response.status()).toBe(200);
  expect(response.headers()["cache-control"]).toContain("no-store");
  return (
    (await response.json()) as {
      lines: { offer_id: string; quantity: number }[];
    }
  ).lines;
}

test.use({ trace: "off", screenshot: "off", video: "off" });

test.describe("transactional authentication", () => {
  test("verifies signup, merges the guest cart once, and resets active sessions", async ({
    page,
    browser,
    baseURL,
  }) => {
    test.setTimeout(60_000);

    const email = `shopper-${randomUUID()}@example.test`;
    const password = `First-${randomUUID()}`;
    const newPassword = `Second-${randomUUID()}`;

    await page.goto("/p/demo-nintendo-01");
    const offer = page.locator('[data-seller-slug="demo-extra-a"]');
    const offerId = await offer.getAttribute("data-offer-id");
    if (!offerId) throw new Error("Missing seeded seller offer");
    await offer
      .getByRole("button", { name: "Add to cart from Demo Seller A" })
      .click();
    await expect(page.getByRole("link", { name: "Cart 1 item" })).toBeVisible();
    const snapshot = await page.evaluate(
      (key) => localStorage.getItem(key),
      guestCartKey,
    );
    if (!snapshot) throw new Error("Guest cart was not saved");

    expect((await page.request.get("/api/v1/cart")).status()).toBe(401);
    await page.goto("/account");
    await expect(page).toHaveURL(/\/sign-in\?/);
    await page.getByRole("link", { name: "Create account" }).click();
    await page.getByLabel("Name", { exact: true }).fill("Smoke Shopper");
    await page.getByLabel("Email address").fill(email);
    await page.getByLabel(/^Password/).fill(password);
    await page.getByRole("button", { name: "Create account" }).click();
    await expect(
      page.getByText(/you’ll receive a verification link/),
    ).toBeVisible();
    // The unverified sign-in below sends a second verification email.
    const signupVerification = await mailText(
      email,
      "Verify your email address",
    );

    await page.getByRole("link", { name: "Back to sign in" }).click();
    const unverified = await page.request.post("/api/auth/sign-in/email", {
      headers: { origin: new URL(page.url()).origin },
      data: { email, password },
    });
    expect(unverified.status()).toBe(403);
    await followAuthLink(
      page,
      signupVerification,
      /^\/api\/auth\/verify-email$/,
    );
    await expect(
      page.getByText("Email verified. You can now sign in."),
    ).toBeVisible();

    await submitSignIn(page, email, password);
    await expect(page).toHaveURL(/\/account$/);
    expect(await cartLines(page)).toEqual([{ offer_id: offerId, quantity: 1 }]);
    expect((await page.request.get("/api/auth/token")).status()).toBe(404);
    const sessionResponse = await page.request.get("/api/auth/get-session");
    expect(sessionResponse.status()).toBe(200);
    expect(sessionResponse.headers()["set-auth-jwt"]).toBeUndefined();
    const session = (await sessionResponse.json()) as {
      session: Record<string, unknown>;
    };
    expect(Object.hasOwn(session.session, "token")).toBe(false);
    expect(
      await page.evaluate((key) => localStorage.getItem(key), guestCartKey),
    ).toBeNull();

    await page.evaluate(
      ({ key, value }) => {
        localStorage.setItem(key, value);
      },
      { key: guestCartKey, value: snapshot },
    );
    await page.goto("/auth/complete?returnTo=%2Fcart");
    await expect(page).toHaveURL(/\/cart$/);
    await page.reload();
    await expect(
      page.getByRole("spinbutton", { name: "Quantity" }),
    ).toHaveValue("1");
    expect(await cartLines(page)).toEqual([{ offer_id: offerId, quantity: 1 }]);
    expect(
      await page.evaluate((key) => localStorage.getItem(key), guestCartKey),
    ).toBeNull();

    const resetContext = await browser.newContext({ baseURL });
    try {
      const reset = await resetContext.newPage();
      await reset.goto("/forgot-password");
      await reset.getByLabel("Email address").fill(email);
      await reset.getByRole("button", { name: "Send reset link" }).click();
      await expect(
        reset.getByText(/you’ll receive a password reset link/),
      ).toBeVisible();
      await followAuthLink(
        reset,
        await mailText(email, "Reset your password"),
        /^\/api\/auth\/reset-password\/[^/]+$/,
      );
      await reset.getByLabel(/^New password/).fill(newPassword);
      await reset.getByRole("button", { name: "Reset password" }).click();
      await expect(
        reset.getByText("Password reset. Sign in with your new password."),
      ).toBeVisible();

      expect((await page.request.get("/api/v1/cart")).status()).toBe(401);
      await submitSignIn(reset, email, password);
      await expect(
        reset.getByText(
          "Check your email address and password, then try again.",
        ),
      ).toBeVisible();
      await submitSignIn(reset, email, newPassword);
      await expect(reset).toHaveURL(/\/account$/);
      expect(await cartLines(reset)).toEqual([
        { offer_id: offerId, quantity: 1 },
      ]);
    } finally {
      await resetContext.close();
    }
  });

  test("requires a signed order email request and delivers it to Mailpit", async ({
    request,
  }) => {
    const secret = process.env.EMAIL_HMAC_SECRET;
    if (!secret)
      throw new Error("Run the signed email smoke test through make smoke");

    const to = `order-${randomUUID()}@example.test`;
    const orderId = randomUUID();
    const path = "/api/internal/email";
    const timestamp = String(Math.floor(Date.now() / 1000));
    const data = JSON.stringify({ template: "order-delivered", to, orderId });
    const sign = (body: string) =>
      "v1=" +
      createHmac("sha256", secret)
        .update(`POST\n${path}\n${timestamp}\n${body}`)
        .digest("hex");

    expect((await request.post(path, { data })).status()).toBe(401);
    const headers = {
      "Content-Type": "application/json",
      "X-Email-Timestamp": timestamp,
      "X-Email-Signature": sign(data + " "),
    };
    expect((await request.post(path, { data, headers })).status()).toBe(401);
    headers["X-Email-Signature"] = sign(data);
    expect((await request.post(path, { data, headers })).status()).toBe(204);

    const message = await mailText(to, "Your order has been delivered");
    expect(message).toContain(orderId);
    expect(message).toContain("/account");
  });
});
