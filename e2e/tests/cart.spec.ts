import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const productPath = "/p/demo-nintendo-01";
const sellerName = "Demo Seller A";

function sellerOffer(page: Page) {
  return page
    .getByRole("region", { name: "Seller offers" })
    .locator('[data-seller-slug="demo-extra-a"]');
}

function orderSummary(page: Page) {
  return page.getByRole("region", { name: "Order summary" });
}

async function addSellerOffer(page: Page) {
  await page.goto(productPath);
  const offer = sellerOffer(page);
  const offerId = await offer.getAttribute("data-offer-id");
  if (!offerId) throw new Error("Missing seeded seller offer ID");
  await offer
    .getByRole("button", { name: `Add to cart from ${sellerName}` })
    .click();
  await page.getByRole("link", { name: "Cart 1 item" }).click();
  await expect(page).toHaveURL(/\/cart$/);
  return offerId;
}

test("the guest cart updates quantity and survives reload before removal", async ({
  page,
  context,
}) => {
  const offerId = await addSellerOffer(page);
  const line = page.locator(`[data-offer-id="${offerId}"]`);
  const quantity = line.getByRole("spinbutton", { name: "Quantity" });
  await expect(line).toContainText(sellerName);
  await expect(orderSummary(page)).toContainText("€5.99");

  const otherTab = await context.newPage();
  await otherTab.goto("/");
  await expect(
    otherTab.getByRole("link", { name: "Cart 1 item" }),
  ).toBeVisible();

  await line.getByRole("button", { name: "Increase quantity" }).click();
  await expect(quantity).toHaveValue("2");
  await expect(orderSummary(page)).toContainText("€11.98");
  await expect(page.getByRole("link", { name: "Cart 2 items" })).toBeVisible();
  await expect(
    otherTab.getByRole("link", { name: "Cart 2 items" }),
  ).toBeVisible();

  await page.reload();
  await expect(quantity).toHaveValue("2");
  await expect(orderSummary(page)).toContainText("€11.98");
  await line.getByRole("button", { name: "Remove", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Your cart is empty" }),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: "Cart 0 items" })).toBeVisible();
  await expect(
    otherTab.getByRole("link", { name: "Cart 0 items" }),
  ).toBeVisible();
});

test("a fresh quote reports a changed price and preserves a blocked quantity", async ({
  page,
  browser,
  baseURL,
}) => {
  await page.goto(productPath);
  const offerId = await sellerOffer(page).getAttribute("data-offer-id");
  if (!offerId) throw new Error("Missing seeded seller offer ID");

  const returningShopper = await browser.newPage({
    baseURL,
    storageState: {
      cookies: [],
      origins: [
        {
          origin: new URL(page.url()).origin,
          localStorage: [
            {
              name: "eneba:cart",
              value: JSON.stringify({
                version: 1,
                id: randomUUID(),
                lines: [
                  { offerId, quantity: 4, lastQuotedUnitPriceCents: 500 },
                ],
              }),
            },
          ],
        },
      ],
    },
  });
  try {
    await returningShopper.goto("/cart");
    const line = returningShopper.locator(`[data-offer-id="${offerId}"]`);
    const quantity = line.getByRole("spinbutton", { name: "Quantity" });
    await expect(quantity).toHaveValue("4");
    await expect(line).toContainText("€5.00");
    await expect(line).toContainText("€5.99");
    await expect(line).toContainText(/only 3/i);
    const summary = orderSummary(returningShopper);
    await expect(summary).toContainText("Available items subtotal");
    await expect(summary).toContainText("€0.00");
    await expect(summary.getByRole("link", { name: "Checkout" })).toHaveCount(
      0,
    );

    await summary.getByRole("link", { name: "Review availability" }).click();
    await expect(line).toBeFocused();
    await line.getByRole("button", { name: "Reduce to 3" }).click();
    await expect(quantity).toHaveValue("3");
    await expect(summary.getByRole("link", { name: "Checkout" })).toBeVisible();
    await expect(orderSummary(returningShopper)).toContainText("€17.97");
    await expect(
      returningShopper.getByRole("link", { name: "Cart 3 items" }),
    ).toBeVisible();
  } finally {
    await returningShopper.close();
  }
});

test("a failed quote keeps the saved cart and offers a retry", async ({
  page,
}) => {
  const offerId = await addSellerOffer(page);
  const line = page.locator(`[data-offer-id="${offerId}"]`);
  const quantity = line.getByRole("spinbutton", { name: "Quantity" });
  await expect(orderSummary(page)).toContainText("€5.99");

  await page.route("**/cart", async (route) => {
    if (route.request().method() === "POST") {
      await route.abort("failed");
    } else {
      await route.continue();
    }
  });
  await quantity.fill("2");
  await line.getByRole("button", { name: "Update quantity" }).click();
  await expect(page.getByRole("button", { name: "Retry quote" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Cart 1 item" })).toBeVisible();
  await expect(orderSummary(page)).toContainText(/subtotal is unavailable/i);

  await page.unroute("**/cart");
  await page.getByRole("button", { name: "Retry quote" }).click();
  await expect(orderSummary(page)).toContainText("€5.99");
  await expect(page.getByRole("link", { name: "Cart 1 item" })).toBeVisible();
});

for (const viewport of [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
]) {
  test(`cart and badge pass axe at ${String(viewport.width)}px`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await addSellerOffer(page);
    const summary = orderSummary(page);
    await expect(summary).toContainText("€5.99");
    await expect(
      summary.getByRole("link", { name: "Checkout" }),
    ).toBeInViewport();
    const { violations } = await new AxeBuilder({ page })
      .withTags([
        "wcag2a",
        "wcag2aa",
        "wcag21a",
        "wcag21aa",
        "wcag22a",
        "wcag22aa",
      ])
      .analyze();
    expect(violations).toEqual([]);
  });
}
