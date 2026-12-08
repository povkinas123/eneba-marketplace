import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test.describe("server-rendered health", () => {
  test.use({ javaScriptEnabled: false });

  test("renders the Go status in the initial document", async ({ page }) => {
    const response = await page.goto("/");

    expect(response?.status()).toBe(200);
    await expect(
      page.getByRole("status", { name: "Server status" }),
    ).toHaveText("ok");
    await expect(page.getByRole("banner")).toBeVisible();
    await expect(page.getByRole("contentinfo")).toBeVisible();

    const product = page.getByRole("article").filter({
      has: page.getByRole("heading", { name: "Orbit Runner" }),
    });
    await expect(product).toBeVisible();
    await expect(product).toHaveCSS("background-color", "rgb(50, 24, 101)");
  });
});

test("rechecks health through the same-origin proxy", async ({ page }) => {
  const requestOrigins = new Set<string>();
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (url.protocol === "http:" || url.protocol === "https:") {
      requestOrigins.add(url.origin);
    }
  });

  await page.goto("/");
  const origin = new URL(page.url()).origin;
  const browserStatus = page.getByRole("status", { name: "Browser status" });
  await expect(browserStatus).toHaveText("Ready to check");

  const responsePromise = page.waitForResponse(
    (response) =>
      response.url() === `${origin}/api/v1/healthz` &&
      response.request().method() === "GET",
  );
  await page.getByRole("button", { name: "Recheck from browser" }).click();
  const response = await responsePromise;

  expect(response.status()).toBe(200);
  expect(await response.json()).toEqual({ status: "ok" });
  await expect(browserStatus).toHaveText("ok");
  expect([...requestOrigins]).toEqual([origin]);
});

test("rejects unknown API paths and unsupported writes", async ({
  request,
}) => {
  const unknown = await request.get("/api/v1/unknown");
  expect(unknown.status()).toBe(404);
  expect(unknown.headers()["content-type"]).toContain(
    "application/problem+json",
  );
  expect(await unknown.json()).toEqual({
    type: "about:blank",
    status: 404,
    title: "Not Found",
  });

  expect((await request.post("/api/v1/healthz")).status()).toBe(405);
});

test("the home page has no automatically detectable WCAG A or AA violations", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.getByRole("status", { name: "Server status" })).toHaveText(
    "ok",
  );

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
