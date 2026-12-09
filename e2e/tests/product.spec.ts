import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const productPath = "/p/demo-nintendo-01";
const title = "Orbit Workshop · Standard";

async function expectProduct(page: Page) {
  await expect(page).toHaveURL(new RegExp(`${productPath}$`));
  await expect(
    page.getByRole("heading", { name: title, level: 1 }),
  ).toBeVisible();
}

function sellerOffers(page: Page) {
  return page.getByRole("region", { name: "Seller offers" });
}

async function expectBestOffer(page: Page) {
  const best = sellerOffers(page).locator('[data-seller-slug="demo-store"]');
  await expect(best).toContainText("Best offer");
  await expect(best).toContainText("€4.99");
}

async function selectOffer(
  page: Page,
  sellerSlug: string,
  sellerName: string,
  price: string,
) {
  const offer = sellerOffers(page).locator(
    `[data-seller-slug="${sellerSlug}"]`,
  );
  const offerID = await offer.getAttribute("data-offer-id");
  expect(offerID).toMatch(/^[a-f0-9-]{36}$/);
  await offer.getByRole("button", { name: /Add to cart/ }).click();
  await expect(offer).toHaveAttribute("data-offer-id", offerID ?? "");
  await expect(offer).toHaveAttribute("data-selected", "true");
  const feedback = page.getByRole("status").filter({ hasText: sellerName });
  await expect(feedback).toContainText(price);
  await expect(feedback).toContainText(/added .* to your cart/i);
  await expectBestOffer(page);
  await page.getByRole("link", { name: "Cart 1 item" }).click();
  await expect(page).toHaveURL(/\/cart$/);
  const cartLine = page.locator(`[data-offer-id="${offerID ?? ""}"]`);
  await expect(cartLine).toContainText(sellerName);
  await expect(cartLine).toContainText(price);
}

test("the homepage product compares three sellers and adds the second offer", async ({
  page,
}) => {
  await page.goto("/");
  await page
    .getByRole("region", { name: "Deals" })
    .locator(`a[href="${productPath}"]`)
    .click();
  await expectProduct(page);

  const offers = sellerOffers(page).locator("[data-offer-id]");
  await expect(offers).toHaveCount(3);
  await expect(offers.nth(0)).toContainText("€4.99");
  await expect(offers.nth(1)).toContainText("€5.99");
  await expect(offers.nth(2)).toContainText("€6.99");
  await expectBestOffer(page);
  await selectOffer(page, "demo-extra-a", "Demo Seller A", "€5.99");
});

test("typo search links to the product and adds the third offer", async ({
  page,
}) => {
  await page.goto("/");
  const search = page.getByRole("combobox", {
    name: "Search games and gift cards",
  });
  await search.fill("orbit workshp standard");
  await search.press("Enter");
  await expect(
    page.getByRole("heading", { name: /Search results for/ }),
  ).toContainText("orbit workshp standard");
  await page
    .locator('[data-store-product="demo-nintendo-01"]')
    .getByRole("link", {
      name: title,
    })
    .click();
  await expectProduct(page);
  await selectOffer(page, "demo-extra-b", "Demo Seller B", "€6.99");
});

test("gallery supports keyboard selection and the page publishes product metadata", async ({
  page,
}) => {
  await page.goto(productPath);
  await expectProduct(page);
  const cover = page.getByRole("img", { name: /orbital workshop/i });
  await expect(cover).toBeVisible();
  await expect(cover).toHaveJSProperty("naturalWidth", 1200);
  const workshop = page.getByRole("button", {
    name: /workbench|repair tools/i,
  });
  await expect(workshop).toHaveAttribute("aria-pressed", "false");
  await workshop.focus();
  await page.keyboard.press("Enter");
  await expect(workshop).toHaveAttribute("aria-pressed", "true");
  const workbench = page.getByRole("img", { name: /workbench|repair tools/i });
  await expect(workbench).toBeVisible();
  await expect(workbench).toHaveJSProperty("naturalWidth", 1200);

  const origin = process.env.SITE_ORIGIN ?? new URL(page.url()).origin;
  const canonical = new URL(productPath, origin).href;
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
    "href",
    canonical,
  );
  await expect(page.locator('meta[property="og:url"]')).toHaveAttribute(
    "content",
    canonical,
  );
  await expect(page.locator('meta[property="og:title"]')).toHaveAttribute(
    "content",
    new RegExp(title),
  );
  const ogImages = page.locator('meta[property="og:image"]');
  await expect(ogImages).toHaveCount(2);
  await expect(ogImages.nth(0)).toHaveAttribute(
    "content",
    new URL("/seed/products/orbit-workshop/cover.webp", origin).href,
  );
  await expect(ogImages.nth(1)).toHaveAttribute(
    "content",
    new URL("/seed/products/orbit-workshop/workshop.webp", origin).href,
  );
  const markup = await page
    .locator('script[type="application/ld+json"]')
    .textContent();
  const product = JSON.parse(markup ?? "{}") as {
    offers?: { lowPrice: number | string; highPrice: number | string };
  };
  expect(product).toMatchObject({
    "@type": "Product",
    name: title,
    offers: { "@type": "AggregateOffer", priceCurrency: "EUR", offerCount: 3 },
  });
  expect(Number(product.offers?.lowPrice)).toBe(4.99);
  expect(Number(product.offers?.highPrice)).toBe(6.99);
  expect(product).not.toHaveProperty("aggregateRating");
});

for (const product of [
  {
    slug: "demo-nintendo-02",
    name: "Mosslight Harbor · Standard",
    description: /ferry/i,
    activation: /Nintendo eShop/i,
  },
  {
    slug: "demo-gift-cards-11",
    name: "Mosslight Harbor Gift Card · €5",
    description: /€5\b/,
    activation: /demo (?:code|key)/i,
  },
]) {
  test(`${product.name} shows a description and activation steps`, async ({
    page,
  }) => {
    await page.goto(`/p/${product.slug}`);
    await expect(
      page.getByRole("heading", { name: product.name, level: 1 }),
    ).toBeVisible();
    await expect(
      page
        .getByRole("region", { name: "About this product" })
        .getByRole("paragraph"),
    ).toHaveText(product.description);
    const steps = page
      .getByRole("region", { name: "How to activate" })
      .getByRole("list");
    await expect(steps).toBeVisible();
    await expect(steps).toContainText(/Reveal key/i);
    await expect(steps).toContainText(product.activation);
  });
}

test("old product links redirect permanently and missing pages return a styled 404", async ({
  page,
  request,
}) => {
  const redirect = await request.get("/product/demo-nintendo-01", {
    maxRedirects: 0,
  });
  expect(redirect.status()).toBe(308);
  expect(
    new URL(redirect.headers().location ?? "", redirect.url()).pathname,
  ).toBe(productPath);

  const missing = await page.goto("/p/no-such-product");
  expect(missing?.status()).toBe(404);
  await expect(
    page.getByRole("heading", { name: /Product not found/, level: 1 }),
  ).toBeVisible();
});

for (const viewport of [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
]) {
  test(`product details and offers pass axe at ${String(viewport.width)}px`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await page.goto(productPath);
    await expectProduct(page);
    await expectBestOffer(page);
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
