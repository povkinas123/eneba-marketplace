import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page, type Response } from "@playwright/test";

const products = "[data-store-product]";
const catalogProxyPrefix = "/api/v1/products";
const facetPath = "/api/v1/products/facets";

async function productIds(page: Page) {
  return Promise.all(
    (await page.locator(products).all()).map((card) =>
      card.getAttribute("data-store-product"),
    ),
  );
}

function catalogProxyRequests(page: Page) {
  const requests: URL[] = [];
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (url.pathname.startsWith(catalogProxyPrefix)) requests.push(url);
  });
  return requests;
}

test("loads cover art on gift cards and games", async ({ page }) => {
  for (const { platform, count } of [
    { platform: "Gift Card", count: 3 },
    { platform: "Steam", count: 1 },
  ]) {
    const query = new URLSearchParams({ platform, sort: "name_asc" });
    await page.goto(`/store?${query.toString()}`);

    for (let index = 0; index < count; index++) {
      const cover = page.locator(products).nth(index).locator("img");
      await expect(cover).toBeVisible();
      await cover.scrollIntoViewIfNeeded();
      await expect
        .poll(() =>
          cover.evaluate(
            (image: { naturalWidth: number }) => image.naturalWidth,
          ),
        )
        .toBeGreaterThan(0);
    }
  }
});

test("filters, sorting, and page survive a server-rendered reload", async ({
  page,
}) => {
  const proxyRequests = catalogProxyRequests(page);
  await page.goto("/store");
  await expect(page.getByRole("heading", { name: "Store" })).toBeVisible();

  await page.getByRole("checkbox", { name: "Steam", exact: true }).click();
  await expect(page).toHaveURL(/[?&]platform=Steam(?:&|$)/);
  await expect
    .poll(async () => {
      const ids = await productIds(page);
      return (
        ids.length === 24 && ids.every((id) => id?.startsWith("demo-steam-"))
      );
    })
    .toBe(true);
  await page.getByRole("checkbox", { name: "Europe", exact: true }).click();
  await expect(page).toHaveURL(/[?&]region=europe(?:&|$)/);
  await expect(page.locator("[data-store-total]")).toHaveText("27 products");

  const sort = page.getByRole("combobox", { name: "Sort by" });
  await sort.click();
  await page.getByRole("option", { name: "Price high to low" }).click();
  await expect(page).toHaveURL(/[?&]sort=price_desc(?:&|$)/);
  await page.getByRole("link", { name: "Page 2", exact: true }).click();
  await expect(page).toHaveURL(/[?&]page=2(?:&|$)/);
  await expect(
    page.getByRole("link", { name: "Page 2", exact: true }),
  ).toHaveAttribute("aria-current", "page");
  // This seeded platform/region combination has 27 products.
  await expect(page.locator(products)).toHaveCount(3);
  const previousUrl = page.url();
  const previousIds = await productIds(page);

  const document = await page.reload();
  await expect(page).toHaveURL(previousUrl);
  await expect(
    page.getByRole("checkbox", { name: "Steam", exact: true }),
  ).toBeChecked();
  await expect(
    page.getByRole("checkbox", { name: "Europe", exact: true }),
  ).toBeChecked();
  await expect(sort).toHaveText("Price high to low");
  await expect(page.locator(products)).toHaveCount(previousIds.length);
  expect(await productIds(page)).toEqual(previousIds);
  const markup = await document?.text();
  for (const id of previousIds) {
    expect(markup).toContain(`data-store-product="${id ?? ""}"`);
  }
  expect(proxyRequests).toEqual([]);

  await page.goBack();
  await expect(page).not.toHaveURL(/[?&]page=2(?:&|$)/);
  await expect(page.locator(products)).toHaveCount(24);
  await page.goForward();
  await expect(page).toHaveURL(previousUrl);
  await expect(page.locator(products)).toHaveCount(3);
  expect(await productIds(page)).toEqual(previousIds);
});

test("dragging previews facet counts before committing a server render", async ({
  page,
}) => {
  const proxyRequests = catalogProxyRequests(page);
  await page.goto("/store?sort=price_desc");
  await expect(page.locator(products)).toHaveCount(24);
  const initialUrl = page.url();
  const initialProducts = await productIds(page);
  const minimum = await page
    .locator('[data-range-thumb="minimum"]:visible')
    .boundingBox();
  const maximum = await page
    .locator('[data-range-thumb="maximum"]:visible')
    .boundingBox();
  if (!minimum || !maximum) throw new Error("Missing price range thumbs");

  const previews: Response[] = [];
  page.on("response", (response) => {
    if (new URL(response.url()).pathname === facetPath && response.ok()) {
      previews.push(response);
    }
  });
  let previewMaximum: string;
  let previewTotal: number;
  const startX = maximum.x + maximum.width / 2;
  const startY = maximum.y + maximum.height / 2;
  await page.mouse.move(startX, startY);
  await page.mouse.down();
  try {
    await page.mouse.move((minimum.x + startX) / 2, startY, { steps: 4 });
    previewMaximum = await page
      .getByRole("slider", { name: "Maximum price" })
      .inputValue();
    const finalPreview = () =>
      previews.find(
        (response) =>
          new URL(response.url()).searchParams.get("max_price_cents") ===
          previewMaximum,
      );
    await expect.poll(() => Boolean(finalPreview())).toBe(true);
    const response = finalPreview();
    if (!response) throw new Error("Missing facet preview for the held thumb");
    const preview = (await response.json()) as { total: number };
    previewTotal = preview.total;
    expect(preview.total).toBeLessThan(400);
    expect(new URL(response.url()).searchParams.has("max_price_cents")).toBe(
      true,
    );
    await expect(page.locator("[data-store-preview-count]")).toContainText(
      String(preview.total),
    );
    await expect(page).toHaveURL(initialUrl);
    expect(await productIds(page)).toEqual(initialProducts);
  } finally {
    await page.mouse.up();
  }

  await expect
    .poll(() => new URL(page.url()).searchParams.get("max_price_cents"))
    .toBe(previewMaximum);
  await expect(page.locator("[data-store-total]")).toHaveText(
    `${String(previewTotal)} products`,
  );
  await expect(page.locator(products)).toHaveCount(24);
  await expect.poll(() => productIds(page)).not.toEqual(initialProducts);
  expect(proxyRequests.length).toBeGreaterThan(0);
  expect(
    proxyRequests.every(
      ({ origin, pathname }) =>
        origin === new URL(initialUrl).origin && pathname === facetPath,
    ),
  ).toBe(true);
});

test("only catalog facet reads are available through the proxy", async ({
  request,
}) => {
  expect((await request.get(catalogProxyPrefix)).status()).toBe(404);
  const invalid = await request.get(
    `${facetPath}?min_price_cents=500&max_price_cents=100`,
  );
  expect(invalid.status()).toBe(422);
  expect(invalid.headers()["content-type"]).toContain(
    "application/problem+json",
  );
});

for (const viewport of [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
]) {
  test(`the store passes axe at ${String(viewport.width)}px`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await page.goto("/store");
    await expect(page.locator(products).first()).toBeVisible();
    await expectAccessible(page);

    if (viewport.width === 390) {
      const open = page.getByRole("button", { name: "Open filters" });
      await open.click();
      const drawer = page.getByRole("dialog", { name: "Filters" });
      await expect(drawer).toBeVisible();
      await expect(
        drawer.getByRole("checkbox", { name: "Steam", exact: true }),
      ).toBeVisible();
      await expectAccessible(page);
      await page.keyboard.press("Escape");
      await expect(drawer).toBeHidden();
      await expect(open).toBeFocused();
    }
  });
}

async function expectAccessible(page: Page) {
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
}
