import { randomUUID } from "node:crypto";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { signUpVerifiedShopper, submitSignIn } from "./helpers/auth";

// Stripe's documented sandbox card numbers. Real card data is never accepted
// by this test, and the workflow starts the app only with sandbox credentials.
const successCard = "4242424242424242";
const declinedCard = "4000000000000002";
const challengeCard = "4000000000003220";

test.use({ trace: "off", screenshot: "off", video: "off" });
test.skip(
  process.env.PLAYWRIGHT_STRIPE_TEST !== "1",
  "Requires the optional Stripe sandbox stack",
);

async function openCheckout(page: Page) {
  const identity = randomUUID();
  const email = `stripe-${identity}@example.test`;
  const password = `Sandbox-${identity}`;

  await signUpVerifiedShopper(page, email, password, "Stripe Sandbox Shopper");
  await submitSignIn(page, email, password);
  await expect(page).toHaveURL(/\/account$/);

  await page.goto("/p/demo-nintendo-01");
  await page
    .getByRole("button", { name: "Add to cart from Demo Seller A" })
    .click();
  await expect(page.getByRole("link", { name: "Cart 1 item" })).toBeVisible();
  await page.goto("/checkout");
  await expect(
    page.getByRole("heading", { name: "Checkout", exact: true }),
  ).toBeVisible();
}

async function enterCard(page: Page, card: string) {
  const frame = page.frameLocator('iframe[title="Secure payment input frame"]');
  await frame.getByLabel(/card number/i).fill(card);
  await frame
    .getByLabel(/expir|mm\s*\/\s*yy/i)
    .fill(`12${String(new Date().getUTCFullYear() + 2).slice(-2)}`);
  await frame.getByLabel(/cvc|security code/i).fill("123");

  const country = frame.getByLabel(/country or region/i);
  if (await country.isVisible()) {
    await country.selectOption("US");
  }
  const postalCode = frame.getByLabel(/zip|postal code/i);
  if (await postalCode.isVisible()) {
    await postalCode.fill("90210");
  }
  await page.getByRole("button", { name: "Pay now", exact: true }).click();
}

async function complete3DS(page: Page) {
  let approval: Locator | undefined;
  await expect
    .poll(
      async () => {
        for (const frame of page.frames()) {
          const button = frame
            .getByRole("button", {
              name: "Complete authentication",
              exact: false,
            })
            .or(frame.locator("#test-source-authorize-3ds"))
            .first();
          if (await button.isVisible()) {
            approval = button;
            return true;
          }
        }
        return false;
      },
      { timeout: 30_000, message: "Expected the Stripe sandbox 3DS challenge" },
    )
    .toBe(true);
  if (!approval) throw new Error("Missing test challenge approval");
  await approval.click();
}

async function expectDelivery(page: Page) {
  await expect(
    page.getByRole("heading", { name: "Payment complete", exact: true }),
  ).toBeVisible({ timeout: 45_000 });
  await expect(page).toHaveURL(/\/checkout\/complete\?attempt=[0-9a-f-]+$/);
  await page.getByRole("link", { name: "View order and keys" }).click();
  await expect(
    page.getByRole("button", { name: "Reveal key", exact: true }),
  ).toBeVisible();
}

test("Stripe card payment delivers the reserved key after the webhook", async ({
  page,
}) => {
  test.setTimeout(90_000);
  await openCheckout(page);
  await enterCard(page, successCard);
  await expectDelivery(page);
});

test("Stripe card decline leaves the Elements form available for a successful retry", async ({
  page,
}) => {
  test.setTimeout(90_000);
  await openCheckout(page);
  await enterCard(page, declinedCard);
  await expect(
    page.getByText("Payment declined. Try a different card."),
  ).toBeVisible({ timeout: 30_000 });
  await expect(page).toHaveURL(/\/checkout$/);
  await enterCard(page, successCard);
  await expectDelivery(page);
});

test("Stripe 3DS authorization reaches the owner-scoped completion page", async ({
  page,
}) => {
  test.setTimeout(90_000);
  await openCheckout(page);
  await enterCard(page, challengeCard);
  await complete3DS(page);
  await expectDelivery(page);
});
