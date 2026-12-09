import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { signUpVerifiedShopper, submitSignIn } from "./helpers/auth";

const root = fileURLToPath(new URL("../../", import.meta.url));
const fixtureKey = /DEMO-KEY-ORBIT-00[12]/;
const timezoneId = "Pacific/Auckland";
const dateTimeFormatter = new Intl.DateTimeFormat("en", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: timezoneId,
});

test.use({ trace: "off", screenshot: "off", video: "off", timezoneId });

function seedAccount(email: string) {
  execFileSync("make", ["seed-account"], {
    cwd: root,
    encoding: "utf8",
    env: { ...process.env, ACCOUNT_FIXTURE_EMAIL: email },
    timeout: 45_000,
  });
}

async function checkAccessibility(page: Page, screen: string) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(
    violations.map(({ id, nodes }) => ({
      id,
      targets: nodes.map(({ target }) => target),
    })),
    `${screen} accessibility violations`,
  ).toEqual([]);
}

async function expectLocalTimes(times: Locator, count: number) {
  await expect(times).toHaveCount(count);
  for (const time of await times.all()) {
    const dateTime = await time.getAttribute("datetime");
    if (!dateTime) throw new Error("Missing timestamp");
    await expect(time).toHaveText(dateTimeFormatter.format(new Date(dateTime)));
  }
}

test("manages profile and sessions, then reveals and copies a purchased key", async ({
  page,
  context,
  browser,
  baseURL,
}) => {
  test.setTimeout(90_000);
  const email = `account-${randomUUID()}@example.test`;
  const password = `Account-${randomUUID()}`;

  await signUpVerifiedShopper(page, email, password, "Account Smoke Shopper");
  seedAccount(email);
  await submitSignIn(page, email, password);

  await expect(
    page.getByRole("heading", { name: "Profile", exact: true }),
  ).toBeVisible();
  await expect(page.getByText(email, { exact: true })).toBeVisible();
  const editName = page.getByRole("button", { name: "Edit name" });
  const displayName = page.getByRole("textbox", { name: "Display name" });
  await expect(displayName).toHaveCount(0);
  await editName.click();
  await expect(displayName).toBeFocused();
  await displayName.fill("Discarded name");
  await displayName.press("Escape");
  await expect(editName).toBeFocused();
  await expect(
    page.getByText("Account Smoke Shopper", { exact: true }),
  ).toBeVisible();

  await editName.click();
  await expect(displayName).toHaveValue("Account Smoke Shopper");
  await displayName.fill("   ");
  const save = page.getByRole("button", { name: "Save profile" });
  await save.click();
  const details = page.getByRole("region", { name: "Personal details" });
  await expect(details.getByRole("alert")).toContainText(
    "Enter a display name of 1 to 100 characters.",
  );
  await checkAccessibility(page, "Profile editor with a validation error");

  await displayName.fill("Updated Account Shopper");
  await save.click();
  await expect(page.getByText("Profile saved.", { exact: true })).toBeVisible();
  await expect(editName).toBeFocused();
  await page.reload();
  await expect(
    page.getByText("Updated Account Shopper", { exact: true }),
  ).toBeVisible();
  await expect(displayName).toHaveCount(0);
  await checkAccessibility(page, "Profile");

  const viewport = page.viewportSize();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(
    page
      .getByRole("navigation", { name: "Account", exact: true })
      .getByRole("link", { name: "Profile", exact: true }),
  ).toHaveAttribute("aria-current", "page");
  await expect(editName).toBeVisible();
  await checkAccessibility(page, "Mobile profile");
  if (viewport) await page.setViewportSize(viewport);

  const otherContext = await browser.newContext({ baseURL });
  try {
    const other = await otherContext.newPage();
    await other.goto("/sign-in");
    await submitSignIn(other, email, password);
    await expect(other).toHaveURL(/\/account$/);

    await page.getByRole("link", { name: "Sessions", exact: true }).click();
    await expect(
      page.getByRole("heading", { name: "Sessions", exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText("Current session", { exact: true }),
    ).toBeVisible();
    const revokeOther = page.getByRole("button", { name: /^Revoke session/ });
    await expect(revokeOther).toHaveCount(1);
    await expectLocalTimes(page.locator("main time"), 4);
    const otherSession = page
      .getByRole("listitem")
      .filter({ has: revokeOther });
    const device = await otherSession.getByRole("heading").innerText();
    const started = await otherSession.locator("time").first().innerText();
    await expect(revokeOther).toHaveAccessibleName(
      `Revoke session for ${device} started ${started}`,
    );

    const sessionsResponse = await page.request.get(
      "/api/auth/account-sessions",
    );
    expect(sessionsResponse.status()).toBe(200);
    expect(sessionsResponse.headers()["cache-control"]).toContain("no-store");
    expect((await sessionsResponse.text()).includes('"token"')).toBe(false);
    await checkAccessibility(page, "Sessions");

    await revokeOther.click();
    await expect(revokeOther).toHaveCount(0);
    await expect
      .poll(async () => {
        const session = await other.request.get("/api/auth/get-session");
        return (await session.text()).trim() === "null";
      })
      .toBe(true);
    await expect(
      page.getByText("Current session", { exact: true }),
    ).toBeVisible();
  } finally {
    await otherContext.close();
  }

  await page
    .getByRole("navigation", { name: "Account", exact: true })
    .getByRole("link", { name: "Orders", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Orders", exact: true }),
  ).toBeVisible();
  for (const status of ["Placed", "Fulfilled", "Cancelled"]) {
    await expect(page.getByText(status, { exact: true })).toBeVisible();
  }
  await expectLocalTimes(page.locator("main time"), 3);
  await checkAccessibility(page, "Orders");

  const fulfilled = page.getByRole("listitem").filter({ hasText: "Fulfilled" });
  await fulfilled.getByRole("link", { name: /^View order/ }).click();
  await expect(
    page.getByRole("heading", { name: "Order details", exact: true }),
  ).toBeVisible();
  await expectLocalTimes(page.locator("main time"), 1);
  const orderPath = new URL(page.url()).pathname;
  const detailResponse = await page.request.get(orderPath);
  expect(fixtureKey.test(await detailResponse.text())).toBe(false);
  await expect(
    page.getByRole("button", { name: "Reveal key", exact: true }),
  ).toHaveCount(2);
  await expect(page.getByText(fixtureKey)).toHaveCount(0);
  await checkAccessibility(page, "Order detail with hidden keys");

  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const firstKey = page.getByRole("region", {
    name: "License key 1",
    exact: true,
  });
  await firstKey
    .getByRole("button", { name: "Reveal key", exact: true })
    .press("Enter");
  const revealedCode = firstKey.getByText(fixtureKey);
  await expect(revealedCode).toBeVisible();
  await expect(
    firstKey.getByRole("button", { name: "Hide key", exact: true }),
  ).toBeFocused();
  await checkAccessibility(page, "Order detail with a revealed key");
  await firstKey.getByRole("button", { name: "Copy key", exact: true }).click();
  await expect(firstKey.getByRole("status")).toContainText(
    "Key copied to clipboard.",
  );
  expect(
    await page.evaluate(
      async (code) => {
        const { clipboard } = navigator as Navigator & {
          clipboard: { readText(): Promise<string> };
        };
        return (await clipboard.readText()) === code;
      },
      await revealedCode.textContent(),
    ),
  ).toBe(true);

  await firstKey.getByRole("button", { name: "Hide key", exact: true }).click();
  await expect(revealedCode).toHaveCount(0);
  await firstKey
    .getByRole("button", { name: "Reveal key", exact: true })
    .click();
  await expect(revealedCode).toBeVisible();
  await page.reload();
  await expect(revealedCode).toHaveCount(0);

  await page.getByRole("link", { name: "My keys", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "My keys", exact: true }),
  ).toBeVisible();
  await expectLocalTimes(page.locator("main time"), 2);
  await checkAccessibility(page, "My keys");
  const orderLinks = page.getByRole("link", { name: /^View key in order/ });
  await expect(orderLinks).toHaveCount(2);
  const target = await orderLinks.first().getAttribute("href");
  expect(target).toMatch(new RegExp(`^${orderPath}#key-[a-f0-9-]+$`));
  await orderLinks.first().click();
  await expect(page).toHaveURL(/\/account\/orders\/[a-f0-9-]+#key-[a-f0-9-]+$/);
  await expect(page.getByText(fixtureKey)).toHaveCount(0);
});
