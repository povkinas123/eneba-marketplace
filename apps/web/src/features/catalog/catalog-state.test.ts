import { expect, test } from "vitest";
import {
  catalogFilterQuery,
  catalogHref,
  normalizeCatalogState,
  priceBounds,
  priceDomain,
  priceThumbs,
  readCatalogState,
} from "./catalog-state";

test("catalog links preserve repeated platform labels and a zero price bound", () => {
  const search = new URLSearchParams(
    "platform=Gift+Card&platform=Steam&platform=Steam&min_price_cents=0",
  );
  const state = normalizeCatalogState(readCatalogState(search));

  expect(catalogFilterQuery(state)).toMatchObject({
    platform: ["Gift Card", "Steam"],
    min_price_cents: 0,
    max_price_cents: undefined,
  });
  const next = new URL(
    catalogHref("/store", { ...state, page: 2 }),
    "http://localhost",
  );
  expect(next.searchParams.getAll("platform")).toEqual(["Gift Card", "Steam"]);
  expect(next.searchParams.get("min_price_cents")).toBe("0");
  expect(next.searchParams.get("page")).toBe("2");
});

test("a one-thumb change preserves the absence of the other price bound", () => {
  const unset = { min_price_cents: null, max_price_cents: null };
  expect(priceBounds(unset, [400, 2000], [400, 1800])).toEqual({
    min_price_cents: null,
    max_price_cents: 1800,
  });
  expect(
    priceBounds({ ...unset, max_price_cents: 1800 }, [400, 2000], [400, 2000]),
  ).toEqual(unset);
});

test("malformed numeric values and an inverted interval fall back safely", () => {
  const search = new URLSearchParams(
    "page=2oops&sort=unknown&min_price_cents=100&max_price_cents=40",
  );
  expect(normalizeCatalogState(readCatalogState(search))).toMatchObject({
    page: 1,
    sort: "name_asc",
    min_price_cents: null,
    max_price_cents: null,
  });
});

test("bookmarked price bounds stay adjustable outside the current price extent", () => {
  const bookmarked = { min_price_cents: 10000, max_price_cents: null };
  const domain = priceDomain(bookmarked, { min_cents: 500, max_cents: 7500 });
  expect(domain).toEqual([500, 10000]);
  expect(priceThumbs(bookmarked, [500, 10000])).toEqual([10000, 10000]);
  expect(priceBounds(bookmarked, [500, 10000], [7000, 10000])).toEqual({
    min_price_cents: 7000,
    max_price_cents: null,
  });
});
