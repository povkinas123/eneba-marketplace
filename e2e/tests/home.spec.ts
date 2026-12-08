import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const root = fileURLToPath(new URL("../../", import.meta.url));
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

function postgres(sql: string, variables: Record<string, string> = {}) {
  const values = Object.entries(variables).flatMap(([name, value]) => [
    "-v",
    `${name}=${value}`,
  ]);
  return execFileSync(
    "docker",
    [
      "compose",
      "exec",
      "-T",
      "--user",
      "postgres",
      "postgres",
      "psql",
      "-XAt",
      "-U",
      "eneba",
      "-d",
      "eneba",
      "-v",
      "ON_ERROR_STOP=1",
      ...values,
    ],
    { cwd: root, encoding: "utf8", input: sql, timeout: 10_000 },
  ).trim();
}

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

test("committed layout edits change homepage order and visibility", async ({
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
