import { expect, test } from "@playwright/test";

test.use({ trace: "off", screenshot: "off", video: "off" });

test("serves catalog data from home through product detail @smoke", async ({
  page,
}) => {
  expect((await page.goto("/"))?.status()).toBe(200);
  const main = page.getByRole("main");
  await expect(
    main.getByRole("heading", { name: "Find your next game.", level: 1 }),
  ).toBeVisible();
  await expect(
    main.locator("[data-home-block-state='ready'] article").first(),
  ).toBeVisible();

  await page
    .getByRole("banner")
    .getByRole("link", { name: "Store", exact: true })
    .click();
  await expect(main.getByRole("heading", { name: "Store" })).toBeVisible();
  const product = main
    .locator("[data-store-product]")
    .first()
    .getByRole("link");
  await expect(product).toBeVisible();
  const title = await product.innerText();
  await product.click();
  await expect(page).toHaveURL(/\/p\/[^/?]+$/);
  await expect(
    main.getByRole("heading", { name: title, exact: true }),
  ).toBeVisible();
});

test.describe("initial health document", () => {
  test.use({ javaScriptEnabled: false });

  test("renders the Go status on the server @smoke", async ({ page }) => {
    expect((await page.goto("/health"))?.status()).toBe(200);
    await expect(
      page.getByRole("status", { name: "Server status" }),
    ).toHaveText("ok");
  });
});

test("rechecks Go through the same-origin proxy @smoke", async ({ page }) => {
  expect((await page.goto("/health"))?.status()).toBe(200);
  const healthEndpoint = new URL("/api/v1/healthz", page.url()).href;
  const response = page.waitForResponse(
    (result) =>
      result.url() === healthEndpoint && result.request().method() === "GET",
  );
  await page.getByRole("button", { name: "Recheck from browser" }).click();
  const health = await response;
  expect(health.status()).toBe(200);
  expect(await health.json()).toEqual({ status: "ok" });
  await expect(page.getByRole("status", { name: "Browser status" })).toHaveText(
    "ok",
  );
});
