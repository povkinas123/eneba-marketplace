import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { mailText, signUpVerifiedShopper, submitSignIn } from "./helpers/auth";
import { postgres } from "./helpers/postgres";

const productPath = "/p/demo-nintendo-75";
const demoSeller = '[data-seller-slug="demo-extra-a"]';
const demoCode = /DEMO-CHECKOUT-[0-9A-F]{32}/;

test.use({ trace: "off", screenshot: "off", video: "off" });
test.skip(
  process.env.PAYMENT_PROVIDER === "stripe",
  "Uses the local fake payment provider",
);

async function enterCheckout(page: Page) {
  await page.goto(productPath);
  await page
    .locator(demoSeller)
    .getByRole("button", { name: "Add to cart from Demo Seller A" })
    .click();
  await page.getByRole("link", { name: "Cart 1 item" }).click();
  await page.getByRole("link", { name: "Checkout", exact: true }).click();
}

async function checkAccessibility(page: Page, view: string) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(
    violations.map(({ id, nodes }) => ({
      id,
      targets: nodes.map(({ target }) => target),
    })),
    `${view} accessibility violations`,
  ).toEqual([]);
}

function pendingAttempt(email: string) {
  return postgres(
    `
    SELECT attempt.id
    FROM checkout.attempts AS attempt
    JOIN account.profiles AS profile ON profile.id = attempt.profile_id
    JOIN auth."user" AS buyer ON buyer.id = profile.auth_user_id
    WHERE buyer.email = :'email' AND attempt.status = 'pending'
      AND attempt.payment_provider = 'fake'
  `,
    { email },
  );
}

test("retries a declined payment, delivers a purchased key, and expires an abandoned checkout", async ({
  page,
}) => {
  test.setTimeout(110_000);
  const email = `checkout-${randomUUID()}@example.test`;
  const password = `Checkout-${randomUUID()}`;

  await signUpVerifiedShopper(page, email, password, "Checkout Smoke Shopper");
  await enterCheckout(page);
  await expect(page).toHaveURL(/\/sign-in\?/);
  await submitSignIn(page, email, password);
  await expect(page).toHaveURL(/\/checkout$/);
  await expect(
    page.getByRole("heading", { name: "Checkout", exact: true }),
  ).toBeVisible();
  await checkAccessibility(page, "Checkout");

  const summary = page.getByRole("region", { name: "Order summary" });
  const payment = page.getByRole("region", { name: "Payment" });
  const total = await summary.getByText(/^€/).last().innerText();
  const pay = page.getByRole("button", {
    name: `Pay ${total} (test)`,
    exact: true,
  });
  const desktopSummary = await summary.boundingBox();
  const desktopPayment = await payment.boundingBox();
  if (!desktopSummary || !desktopPayment) {
    throw new Error("Missing checkout panels");
  }
  expect(desktopSummary.x).toBeGreaterThan(
    desktopPayment.x + desktopPayment.width,
  );

  const mobileViewport = { width: 390, height: 844 };
  await page.setViewportSize(mobileViewport);
  const mobileSummary = await summary.boundingBox();
  const mobilePayment = await payment.boundingBox();
  const mobilePay = await pay.boundingBox();
  if (!mobileSummary || !mobilePayment || !mobilePay) {
    throw new Error("Missing mobile checkout controls");
  }
  expect(mobilePayment.y).toBeGreaterThan(
    mobileSummary.y + mobileSummary.height,
  );
  expect(mobilePay.y).toBeGreaterThan(mobileViewport.height - 96);
  expect(mobilePay.y + mobilePay.height).toBeLessThanOrEqual(
    mobileViewport.height,
  );
  await checkAccessibility(page, "Mobile checkout");

  await page.getByRole("button", { name: "Simulate a decline" }).click();
  await expect(page.getByText(/declined/i).first()).toBeVisible();
  const originalAttempt = pendingAttempt(email);
  expect(originalAttempt).toMatch(/^[a-f0-9-]{36}$/);

  await page.reload();
  await pay.click();
  await expect(
    page.getByRole("heading", { name: "Payment complete" }),
  ).toBeVisible();
  expect(new URL(page.url()).searchParams.get("attempt")).toBe(originalAttempt);
  await checkAccessibility(page, "Checkout completion");

  const order = page.getByRole("link", { name: "View order and keys" });
  const href = await order.getAttribute("href");
  if (!href) throw new Error("Missing delivered order link");
  const orderPath = new URL(href, page.url()).pathname;
  expect(await mailText(email, "Your order has been delivered")).toContain(
    orderPath,
  );

  await order.click();
  await expect(
    page.getByRole("heading", { name: "Order details" }),
  ).toBeVisible();
  const revealedKey = page.getByText(demoCode);
  await expect(revealedKey).toHaveCount(0);
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.getByRole("button", { name: "Reveal key", exact: true }).click();
  await expect(revealedKey).toBeVisible();
  await page.getByRole("button", { name: "Copy key", exact: true }).click();
  await expect(page.getByText("Key copied to clipboard.")).toBeVisible();
  expect(
    await page.evaluate(
      async (code) => {
        const { clipboard } = navigator as Navigator & {
          clipboard: { readText(): Promise<string> };
        };
        return (await clipboard.readText()) === code;
      },
      await revealedKey.textContent(),
    ),
  ).toBe(true);
  await expect(page.getByRole("link", { name: "Cart 0 items" })).toBeVisible();

  await enterCheckout(page);
  await page.getByRole("button", { name: "Simulate a decline" }).click();
  await expect(page.getByText(/declined/i).first()).toBeVisible();
  const abandonedAttempt = pendingAttempt(email);
  expect(abandonedAttempt).toMatch(/^[a-f0-9-]{36}$/);
  expect(abandonedAttempt).not.toBe(originalAttempt);
  postgres(
    `
    UPDATE checkout.attempts
    SET reservation_expires_at = now() - interval '1 second'
    WHERE id = :'attempt'::uuid AND status = 'pending' AND payment_provider = 'fake'
  `,
    { attempt: abandonedAttempt },
  );
  await page.goto(
    `/checkout/complete?attempt=${abandonedAttempt}&payment_intent=pi_placeholder&payment_intent_client_secret=placeholder&redirect_status=succeeded`,
  );
  expect(new URL(page.url()).search).toBe(`?attempt=${abandonedAttempt}`);
  await expect(
    page.getByRole("heading", { name: "Checkout ended" }),
  ).toBeVisible({
    timeout: 45_000,
  });

  await page.goto("/cart");
  await expect(page.getByRole("link", { name: "Cart 1 item" })).toBeVisible();
  await expect(
    page.getByRole("spinbutton", { name: "Quantity" }),
  ).toBeEnabled();
});
