import {
  createLoader,
  createParser,
  createSerializer,
  parseAsNativeArrayOf,
  parseAsString,
  parseAsStringLiteral,
  type inferParserType,
} from "nuqs/server";

export const catalogFacets = ["platform", "region", "genre", "type"] as const;
export type CatalogFacet = (typeof catalogFacets)[number];

export const facetLabels: Record<CatalogFacet, string> = {
  platform: "Platform",
  region: "Region",
  genre: "Genre",
  type: "Type",
};

const sortValues = ["name_asc", "price_asc", "price_desc", "newest"] as const;
const catalogSort = parseAsStringLiteral([...sortValues, "relevance"] as const);

export const sortOptions = [
  { value: "name_asc", label: "Name A–Z" },
  { value: "price_asc", label: "Price low to high" },
  { value: "price_desc", label: "Price high to low" },
  { value: "newest", label: "Newest" },
] as const satisfies readonly {
  value: (typeof sortValues)[number];
  label: string;
}[];

export const searchSortOptions = [
  { value: "relevance", label: "Relevance" },
  ...sortOptions,
] as const;

export const maxFacetValues = 20;
export const maxPage = 1_000_000;

const slug = createParser({
  parse(value) {
    return value.length <= 64 && /^[a-z0-9]+(?:[-_][a-z0-9]+)*$/.test(value)
      ? value
      : null;
  },
  serialize: (value: string) => value,
});

const platformLabel = createParser({
  parse(value) {
    return /^[\p{L}\p{M}\p{N}\p{P}\p{S} ]{1,100}$/u.test(value) &&
      value.trim() === value
      ? value
      : null;
  },
  serialize: (value: string) => value,
});

function boundedInteger(min: number, max: number) {
  return createParser({
    parse(value) {
      if (!/^[0-9]+$/.test(value)) return null;
      const number = Number(value);
      return Number.isSafeInteger(number) && number >= min && number <= max
        ? number
        : null;
    },
    serialize: (value: number) => String(value),
  });
}

const facetValues = parseAsNativeArrayOf(slug);
const price = boundedInteger(0, Number.MAX_SAFE_INTEGER);
const filterParsers = {
  platform: parseAsNativeArrayOf(platformLabel),
  region: facetValues,
  genre: facetValues,
  type: parseAsNativeArrayOf(
    parseAsStringLiteral(["game", "gift_card"] as const),
  ),
  min_price_cents: price,
  max_price_cents: price,
};

export const catalogParsers = {
  ...filterParsers,
  sort: catalogSort.withDefault("name_asc"),
  page: boundedInteger(1, maxPage).withDefault(1),
  page_size: boundedInteger(1, 100).withDefault(24),
};

export const searchCatalogParsers = {
  ...catalogParsers,
  q: parseAsString,
  sort: catalogSort.withDefault("relevance"),
};

export type CatalogState = inferParserType<typeof catalogParsers>;
export type CatalogFilters = inferParserType<typeof filterParsers>;
export type PriceBounds = Pick<
  CatalogFilters,
  "min_price_cents" | "max_price_cents"
>;
export type PriceRange = [number, number];

export const readCatalogState = createLoader(catalogParsers);
export const readSearchCatalogState = createLoader(searchCatalogParsers);
const previewParsers = { ...filterParsers, q: parseAsString };
export const readCatalogFilters = createLoader(previewParsers);
export const serializeCatalogFilters = createSerializer(previewParsers);
export const catalogHref = createSerializer(catalogParsers);
export const searchCatalogHref = createSerializer(searchCatalogParsers);

export const clearCatalogFilters: CatalogFilters = {
  platform: [],
  region: [],
  genre: [],
  type: [],
  min_price_cents: null,
  max_price_cents: null,
};

function normalizeFacet<T extends string>(values: T[]) {
  return [...new Set(values)].sort().slice(0, maxFacetValues);
}

export function normalizeCatalogState(
  state: CatalogState,
  searching = false,
): CatalogState {
  const { min_price_cents: min, max_price_cents: max } = state;
  const validPrice = min === null || max === null || min <= max;
  return {
    ...state,
    sort: !searching && state.sort === "relevance" ? "name_asc" : state.sort,
    platform: normalizeFacet(state.platform),
    region: normalizeFacet(state.region),
    genre: normalizeFacet(state.genre),
    type: normalizeFacet(state.type),
    min_price_cents: validPrice ? min : null,
    max_price_cents: validPrice ? max : null,
  };
}

export function catalogFilterQuery(filters: CatalogFilters) {
  return {
    platform: filters.platform.length ? filters.platform : undefined,
    region: filters.region.length ? filters.region : undefined,
    genre: filters.genre.length ? filters.genre : undefined,
    type: filters.type.length ? filters.type : undefined,
    min_price_cents: filters.min_price_cents ?? undefined,
    max_price_cents: filters.max_price_cents ?? undefined,
  };
}

export function priceDomain(
  filters: PriceBounds,
  available: { min_cents: number | null; max_cents: number | null },
): PriceRange | null {
  const { min_cents: min, max_cents: max } = available;
  if (min === null || max === null) return null;
  return [
    Math.min(
      min,
      filters.min_price_cents ?? min,
      filters.max_price_cents ?? min,
    ),
    Math.max(
      max,
      filters.min_price_cents ?? max,
      filters.max_price_cents ?? max,
    ),
  ];
}

export function priceThumbs(
  filters: PriceBounds,
  domain: PriceRange,
): PriceRange {
  const [min, max] = domain;
  const clamp = (amount: number) => Math.min(max, Math.max(min, amount));
  return [
    clamp(filters.min_price_cents ?? min),
    clamp(filters.max_price_cents ?? max),
  ];
}

export function priceBounds(
  filters: PriceBounds,
  domain: PriceRange,
  next: PriceRange,
): PriceBounds {
  const [previousMin, previousMax] = priceThumbs(filters, domain);
  const [min, max] = next;
  return {
    min_price_cents:
      min === previousMin
        ? filters.min_price_cents
        : min === domain[0]
          ? null
          : min,
    max_price_cents:
      max === previousMax
        ? filters.max_price_cents
        : max === domain[1]
          ? null
          : max,
  };
}
