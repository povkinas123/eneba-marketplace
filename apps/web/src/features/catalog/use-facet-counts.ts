"use client";

import { useEffect, useRef, useState } from "react";
import { createBrowserApiClient } from "@/lib/api/browser";
import {
  catalogFilterQuery,
  readCatalogFilters,
  type PriceBounds,
} from "./catalog-state";
import type { CatalogFacets } from "./catalog-types";

const previewIntervalMs = 150;

export type DraftFacetCounts = PriceBounds & { gesture: number };
type Sample = DraftFacetCounts & { scope: string };
type Preview = {
  sample: Sample;
  facets: CatalogFacets | undefined;
  unavailable: boolean;
};

export function useFacetCounts(scope: string, draft: DraftFacetCounts | null) {
  const [sample, setSample] = useState<Sample | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const lastSampleAt = useRef(0);

  const min = draft?.min_price_cents;
  const max = draft?.max_price_cents;
  const gesture = draft?.gesture;
  useEffect(() => {
    if (min === undefined || max === undefined || gesture === undefined) return;
    const remaining =
      previewIntervalMs - (performance.now() - lastSampleAt.current);
    const timer = window.setTimeout(
      () => {
        lastSampleAt.current = performance.now();
        setSample({
          scope,
          gesture,
          min_price_cents: min,
          max_price_cents: max,
        });
      },
      Math.max(0, remaining),
    );
    return () => {
      window.clearTimeout(timer);
    };
  }, [scope, gesture, min, max]);

  const request =
    draft && sample?.scope === scope && sample.gesture === gesture
      ? sample
      : null;

  useEffect(() => {
    if (!request) return;
    const controller = new AbortController();
    const activeSample = request;
    const filters = readCatalogFilters(activeSample.scope);
    const query = {
      ...catalogFilterQuery({
        ...filters,
        min_price_cents: activeSample.min_price_cents,
        max_price_cents: activeSample.max_price_cents,
      }),
      q: filters.q ?? undefined,
    };
    void (async () => {
      let facets: CatalogFacets | undefined;
      try {
        const { data } = await createBrowserApiClient().GET(
          "/v1/products/facets",
          {
            params: { query },
            signal: controller.signal,
          },
        );
        facets = data;
      } catch {
        // Keep the most recent display while only the price preview is unavailable.
      }
      if (controller.signal.aborted) return;
      setPreview((previous) => ({
        sample: activeSample,
        facets:
          facets ??
          (previous?.sample.scope === activeSample.scope &&
          previous.sample.gesture === activeSample.gesture
            ? previous.facets
            : undefined),
        unavailable: !facets,
      }));
    })();
    return () => {
      controller.abort();
    };
  }, [request]);

  const current =
    draft &&
    preview?.sample.scope === scope &&
    preview.sample.gesture === gesture
      ? preview
      : null;
  const isPending = Boolean(draft && (!request || current?.sample !== request));
  return {
    counts: current?.facets,
    isPending,
    unavailable: Boolean(current?.unavailable && !isPending),
  };
}
