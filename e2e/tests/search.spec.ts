import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const typo = "orbit workshp standard";
const title = "Orbit Workshop · Standard";
const suggestionsPath = "/api/v1/search/suggest";
const selectedProductPath = "/p/demo-nintendo-01";

function searchInput(page: Page) {
  return page
    .getByRole("banner")
    .getByRole("combobox", { name: "Search products" });
}

function homeSearchInput(page: Page) {
  return page.getByRole("main").getByRole("combobox", {
    name: "Search games and gift cards",
  });
}

test("the header keeps browse links visible and gives mobile search its own row", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/store");
  const header = page.getByRole("banner");
  const store = header.getByRole("link", { name: "Store", exact: true });
  const giftCards = header.getByRole("link", {
    name: "Gift cards",
    exact: true,
  });
  const cart = header.getByRole("link", { name: /Cart 0 items/ });
  const input = searchInput(page);

  await expect(store).toHaveAttribute("aria-current", "page");
  const desktopStore = await store.boundingBox();
  const desktopInput = await input.boundingBox();
  const desktopCart = await cart.boundingBox();
  if (!desktopStore || !desktopInput || !desktopCart) {
    throw new Error("Expected store, search, and cart in the desktop header.");
  }
  expect(desktopStore.y).toBeCloseTo(desktopInput.y);
  expect(desktopCart.y).toBeCloseTo(desktopInput.y);
  expect(desktopStore.x + desktopStore.width).toBeLessThan(desktopInput.x);
  expect(desktopInput.x + desktopInput.width).toBeLessThan(desktopCart.x);

  await page.setViewportSize({ width: 320, height: 800 });
  const mobileCart = await cart.boundingBox();
  const mobileInput = await input.boundingBox();
  const mobileStore = await store.boundingBox();
  if (!mobileCart || !mobileInput || !mobileStore) {
    throw new Error("Expected cart, search, and store in the mobile header.");
  }
  expect(mobileInput.y).toBeGreaterThan(mobileCart.y + mobileCart.height);
  expect(mobileStore.y).toBeGreaterThan(mobileInput.y + mobileInput.height);
  expect(mobileInput.width).toBeGreaterThan(240);
  await expect(
    header.getByRole("button", { name: "Search", exact: true }),
  ).toBeVisible();

  await giftCards.click();
  await expect(page).toHaveURL(/\/store\?type=gift_card$/);
  await expect(giftCards).toHaveAttribute("aria-current", "page");
  await expect(store).not.toHaveAttribute("aria-current", "page");
  await expect(input).toBeVisible();
});

test("a header typo suggests the correct product and opens it by keyboard", async ({
  page,
}) => {
  await page.goto("/store");
  const input = searchInput(page);
  const suggestions = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === suggestionsPath && response.ok(),
  );

  await input.fill(typo);
  expect(new URL((await suggestions).url()).origin).toBe(
    new URL(page.url()).origin,
  );
  const top = page.getByRole("option").first();
  await expect(top).toContainText(title);
  await expect(top).toContainText("Nintendo");
  await expect(
    top.locator("mark").filter({ hasText: "Workshop" }),
  ).toBeVisible();

  await input.press("ArrowDown");
  await input.press("Enter");
  await expect(page).toHaveURL(new RegExp(`${selectedProductPath}$`));
  await expect(
    page.getByRole("heading", { name: title, level: 1 }),
  ).toBeVisible();
  await expect(page.getByRole("main")).toContainText("Nintendo");
  await expect(page.getByRole("main")).toContainText("€4.99");
  await expect(searchInput(page)).toBeVisible();
});

test("clicking a partial-title suggestion opens its product", async ({
  page,
}) => {
  await page.goto("/");
  await homeSearchInput(page).fill("bramble sig");
  const top = page.getByRole("option").first();
  await expect(top).toContainText("Bramble Signal · Standard");
  await top.click();
  await expect(page).toHaveURL(/\/p\/demo-nintendo-12$/);
  await expect(
    page.getByRole("heading", { name: "Bramble Signal · Standard", level: 1 }),
  ).toBeVisible();
});

test("plain Enter opens full search and a correction keeps active filters", async ({
  page,
  request,
}) => {
  await page.goto("/");
  const input = homeSearchInput(page);
  await input.fill(typo);
  await expect(page.getByRole("option").first()).toContainText(title);
  await input.press("Enter");
  await expect(
    page.getByRole("heading", { name: /Search results for/ }),
  ).toContainText(typo);
  const expectedCover = page.locator('[data-store-product="demo-nintendo-01"]');
  await expect(
    expectedCover.getByRole("link", { name: title }),
  ).toHaveAttribute("href", selectedProductPath);

  const steam = page.getByRole("checkbox", { name: "Steam", exact: true });
  await steam.click();
  await expect(page).toHaveURL(/[?&]platform=Steam(?:&|$)/);
  await expect(
    page.locator('[data-store-product="demo-steam-01"]'),
  ).toBeVisible();
  await page.reload();
  await expect(steam).toBeChecked();
  const correctedQuery = page
    .getByText("Did you mean", { exact: false })
    .getByRole("link", { name: title });
  await expect(correctedQuery).toBeVisible();
  await correctedQuery.click();
  await expect(
    page.getByRole("heading", { name: /Search results for/ }),
  ).toContainText(title);
  await expect(steam).toBeChecked();
  await expect(page.getByText("Did you mean", { exact: false })).toHaveCount(0);
  expect((await request.get("/api/v1/search?q=orbit")).status()).toBe(404);
  expect((await request.get("/p/no-such-product")).status()).toBe(404);
});

test("a new keystroke cancels an outstanding suggestion request", async ({
  page,
}) => {
  let release: (() => void) | undefined;
  const delayed = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/api/v1/search/suggest?*", async (route) => {
    const q = new URL(route.request().url()).searchParams.get("q");
    if (q === "orbit") await delayed;

    await route
      .fulfill({
        json: {
          suggestions: [
            {
              slug: q === "orbit" ? "demo-nintendo-01" : "demo-nintendo-02",
              name: q === "orbit" ? "Orbit Workshop" : "Mosslight Harbor",
              platform: "Nintendo",
              region: "Global",
            },
          ],
        },
      })
      .catch((error: unknown) => {
        if (q !== "orbit") throw error;
      });
  });
  await page.goto("/health");
  const input = searchInput(page);
  const started = page.waitForRequest(
    (request) => new URL(request.url()).searchParams.get("q") === "orbit",
  );
  try {
    await input.fill("orbit");
    await started;
    const aborted = page.waitForEvent("requestfailed", {
      predicate: (request) =>
        new URL(request.url()).searchParams.get("q") === "orbit",
    });
    await input.fill("moss");
    expect((await aborted).failure()?.errorText).toContain("ABORTED");
    await expect(
      page.getByRole("option", { name: /Mosslight Harbor/ }),
    ).toBeVisible();
    release?.();
    await expect(
      page.getByRole("option", { name: /Orbit Workshop/ }),
    ).toHaveCount(0);
    await input.press("Escape");
    await expect(
      page.getByRole("listbox", { includeHidden: true }),
    ).toHaveCount(0);
    await expect(input).toHaveValue("moss");
  } finally {
    release?.();
  }
});

test("price facet previews carry the current search query", async ({
  page,
}) => {
  await page.goto("/search?q=orbit&platform=Steam");
  await expect(page.locator("[data-store-product]").first()).toBeVisible();
  const maximum = await page
    .locator('[data-range-thumb="maximum"]:visible')
    .boundingBox();
  const minimum = await page
    .locator('[data-range-thumb="minimum"]:visible')
    .boundingBox();
  if (!minimum || !maximum) throw new Error("Missing search price range");

  const preview = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === "/api/v1/products/facets" &&
      response.ok(),
  );
  const startX = maximum.x + maximum.width / 2;
  const y = maximum.y + maximum.height / 2;
  await page.mouse.move(startX, y);
  await page.mouse.down();
  try {
    await page.mouse.move((minimum.x + startX) / 2, y);
    const request = new URL((await preview).url());
    expect(request.searchParams.get("q")).toBe("orbit");
    expect(request.searchParams.getAll("platform")).toEqual(["Steam"]);
    expect(request.searchParams.has("max_price_cents")).toBe(true);
    expect(new URL(page.url()).searchParams.has("max_price_cents")).toBe(false);
  } finally {
    await page.mouse.up();
  }
});

for (const viewport of [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
]) {
  test(`homepage suggestions pass axe at ${String(viewport.width)}px`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await page.goto("/");
    await homeSearchInput(page).fill(typo);
    await expect(page.getByRole("option").first()).toContainText(title);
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
