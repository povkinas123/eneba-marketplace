"use client";

import { Button } from "@repo/components/button";
import { Filters, type FilterGroup } from "@repo/components/filters";
import { RangeSlider } from "@repo/components/range-slider";
import {
  catalogFacets,
  facetLabels,
  maxFacetValues,
  type CatalogFacet,
  type CatalogFilters,
  type PriceRange,
} from "./catalog-state";
import type { CatalogFacetOption, CatalogFacets } from "./catalog-types";
import { formatPrice, formatProductCount } from "./format";

type Preview = {
  counts: CatalogFacets | undefined;
  isPending: boolean;
  unavailable: boolean;
};

export function FilterPanel({
  facets,
  selected,
  domain,
  range,
  preview,
  onChoiceChange,
  onRangeChange,
  onRangeCommit,
  onClear,
  hasFilters,
  guided,
  heading,
}: {
  facets: CatalogFacets;
  selected: CatalogFilters;
  domain: PriceRange | null;
  range: PriceRange | null;
  preview: Preview | null;
  onChoiceChange: (
    group: CatalogFacet,
    value: string,
    checked: boolean,
  ) => void;
  onRangeChange: (range: PriceRange) => void;
  onRangeCommit: (range: PriceRange) => void;
  onClear: () => void;
  hasFilters: boolean;
  guided: boolean;
  heading?: string;
}) {
  const groups = catalogFacets.map((group) => ({
    id: group,
    label: facetLabels[group],
    options: groupOptions(
      facets[group],
      preview?.counts?.[group],
      selected[group],
    ),
    defaultOpen:
      !guided ||
      group === "platform" ||
      group === "region" ||
      selected[group].length > 0,
  }));
  const priceRange = (
    <div className="grid gap-1">
      {!guided && <h2 className="text-label font-bold">Price</h2>}
      {domain && range ? (
        <RangeSlider
          min={domain[0]}
          max={domain[1]}
          value={range}
          onValueChange={onRangeChange}
          onValueCommitted={onRangeCommit}
          formatValue={formatPrice}
          minLabel="Minimum price"
          maxLabel="Maximum price"
        />
      ) : (
        <p className="text-caption text-muted">
          No price range for these filters.
        </p>
      )}
      {preview && (
        <p
          className="text-caption text-muted"
          role="status"
          data-store-preview-count
        >
          {preview.isPending && !preview.counts
            ? "Updating price preview…"
            : preview.unavailable && !preview.counts
              ? "Price preview unavailable."
              : preview.counts
                ? `${formatProductCount(preview.counts.total)} in this range`
                : null}
        </p>
      )}
    </div>
  );
  const priceGroup: FilterGroup = {
    id: "price",
    label: "Price",
    content: priceRange,
    defaultOpen:
      selected.min_price_cents !== null || selected.max_price_cents !== null,
  };

  return (
    <Filters
      heading={heading}
      groups={
        guided
          ? [...groups.slice(0, 2), priceGroup, ...groups.slice(2)]
          : groups
      }
      selected={{
        platform: selected.platform,
        region: selected.region,
        genre: selected.genre,
        type: selected.type,
      }}
      className={guided ? "gap-2 self-start" : "self-start"}
      priceRange={guided ? undefined : priceRange}
      actions={
        hasFilters ? (
          <Button variant="secondary" onClick={onClear}>
            Clear filters
          </Button>
        ) : undefined
      }
      onSelectionChange={(id, value, checked) => {
        const group = catalogFacets.find((candidate) => candidate === id);
        if (group) onChoiceChange(group, value, checked);
      }}
    />
  );
}

function groupOptions(
  base: CatalogFacetOption[],
  preview: CatalogFacetOption[] | undefined,
  selected: readonly string[],
) {
  const previewCounts = preview
    ? new Map(preview.map(({ value, count }) => [value, count]))
    : null;
  const options = new Map(
    base.map((option) => [
      option.value,
      {
        ...option,
        count: previewCounts
          ? (previewCounts.get(option.value) ?? 0)
          : option.count,
      },
    ]),
  );

  for (const option of preview ?? []) {
    if (!options.has(option.value)) options.set(option.value, option);
  }
  for (const value of selected) {
    if (!options.has(value))
      options.set(value, { value, label: value, count: 0 });
  }
  return [...options.values()].map((option) => ({
    ...option,
    disabled:
      !selected.includes(option.value) &&
      (option.count === 0 || selected.length >= maxFacetValues),
  }));
}
