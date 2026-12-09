import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

import { postgres } from "./helpers/postgres";
const layoutTypes = [
  "hero_banner",
  "deals",
  "bestsellers",
  "new_releases",
  "category_tiles",
] as const;

type LayoutRow = {
  id: string;
  type: string;
  position: number;
  active: boolean;
};

function layoutRows() {
  const result = postgres(`
    SELECT jsonb_agg(
      jsonb_build_object('id', slug, 'type', block_type, 'position', position, 'active', active)
      ORDER BY position
    )
    FROM home.home_blocks;
  `);
  return (JSON.parse(result) ?? []) as LayoutRow[];
}

function displayedIds(rows: LayoutRow[]) {
  return rows
    .filter(
      (row) => row.active && layoutTypes.some((type) => type === row.type),
    )
    .sort(
      (a, b) =>
        Number(b.type === "bestsellers") - Number(a.type === "bestsellers"),
    )
    .map((row) => row.id);
}

async function expectLayout(page: Page, ids: string[]) {
  const sections = page.locator("main [data-home-block]");
  await expect(sections).toHaveCount(ids.length);
  await Promise.all(
    ids.map((id, index) =>
      expect(sections.nth(index)).toHaveAttribute("data-home-block-id", id),
    ),
  );
  await expect(
    page.locator("main [data-home-block-state='ready']"),
  ).toHaveCount(ids.length);
}

// These tests share the disposable Compose database used by the web service.
test.describe.configure({ mode: "serial" });

test("committed editorial layout edits preserve the lead bestseller shelf", async ({
  page,
}) => {
  const before = layoutRows();
  const hero = before.find((row) => row.type === "hero_banner" && row.active);
  const deals = before.find((row) => row.type === "deals" && row.active);
  const categories = before.find(
    (row) => row.type === "category_tiles" && row.active,
  );
  if (!hero || !deals || !categories) {
    throw new Error(
      "Run the homepage smoke tests against a freshly seeded Compose stack.",
    );
  }

  expect((await page.goto("/"))?.status()).toBe(200);
  const originalIds = displayedIds(before);
  await expectLayout(page, originalIds);
  const expectedIds = originalIds
    .map((id) => {
      if (id === hero.id) return deals.id;
      if (id === deals.id) return hero.id;
      return id;
    })
    .filter((id) => id !== categories.id);

  const positions = {
    hero_position: String(hero.position),
    deals_position: String(deals.position),
  };
  try {
    postgres(
      `
        BEGIN;
        SET CONSTRAINTS ALL DEFERRED;
        UPDATE home.home_blocks
        SET position = CASE block_type
          WHEN 'hero_banner' THEN :'deals_position'::integer
          WHEN 'deals' THEN :'hero_position'::integer
        END
        WHERE block_type IN ('hero_banner', 'deals');
        UPDATE home.home_blocks SET active = false WHERE block_type = 'category_tiles';
        COMMIT;
      `,
      positions,
    );
    expect(displayedIds(layoutRows())).toEqual(expectedIds);
    expect((await page.reload())?.status()).toBe(200);
    await expectLayout(page, expectedIds);
    await expect(
      page.locator("[data-home-block='category_tiles']"),
    ).toHaveCount(0);
  } finally {
    postgres(
      `
        BEGIN;
        SET CONSTRAINTS ALL DEFERRED;
        UPDATE home.home_blocks
        SET position = CASE block_type
          WHEN 'hero_banner' THEN :'hero_position'::integer
          WHEN 'deals' THEN :'deals_position'::integer
        END
        WHERE block_type IN ('hero_banner', 'deals');
        UPDATE home.home_blocks SET active = true WHERE block_type = 'category_tiles';
        COMMIT;
      `,
      positions,
    );
  }
});

test("homepage browse links open the corresponding store filters", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.getByRole("search")).toHaveCount(1);
  await expect(
    page.getByRole("main").getByRole("combobox", {
      name: "Search games and gift cards",
    }),
  ).toBeVisible();

  await page.getByRole("link", { name: "Browse games", exact: true }).click();
  await expect(page).toHaveURL(/\/store\?type=game$/);

  await page.goBack();
  await page
    .getByRole("navigation", { name: "Shop by platform" })
    .getByRole("link", { name: "Steam", exact: true })
    .click();
  await expect(page).toHaveURL(/\/store\?/);
  const filters = new URL(page.url()).searchParams;
  expect(filters.getAll("type")).toEqual(["game"]);
  expect(filters.getAll("platform")).toEqual(["Steam"]);

  await page
    .getByRole("banner")
    .getByRole("link", { name: "Gift cards", exact: true })
    .click();
  await expect(page).toHaveURL(/\/store\?type=gift_card$/);

  await page
    .getByRole("contentinfo")
    .getByRole("navigation", { name: "Browse" })
    .getByRole("link", { name: "Games", exact: true })
    .click();
  await expect(page).toHaveURL(/\/store\?type=game$/);
});

for (const viewport of [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
]) {
  test(`the resolved homepage passes axe at ${String(viewport.width)}px`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    expect((await page.goto("/"))?.status()).toBe(200);
    await expect(
      page.locator("main [data-home-block-state='ready']"),
    ).toHaveCount(layoutTypes.length);
    await expect(
      page.locator("[data-home-block='bestsellers'] article").first(),
    ).toBeVisible();
    const banner = page.locator("[data-home-block='hero_banner'] img").first();
    await expect(banner).toBeVisible();
    await expect
      .poll(() =>
        banner.evaluate(
          (image: { naturalWidth: number }) => image.naturalWidth,
        ),
      )
      .toBeGreaterThan(0);
    for (const type of ["deals", "new_releases"]) {
      await expect(
        page.locator(`[data-home-block='${type}'] article`).first(),
      ).toBeVisible();
    }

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
