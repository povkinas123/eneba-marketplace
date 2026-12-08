import "server-only";

import { createServerApiClient } from "@/lib/api/server";

export type HomeResponse<T> =
  | { status: "ready"; data: T }
  | { status: "missing" }
  | { status: "unavailable" };

async function readHomeResponse<T>(
  request: Promise<{ data?: T; response: Response }>,
): Promise<HomeResponse<T>> {
  try {
    const { data, response } = await request;
    if (response.status === 404) return { status: "missing" };
    if (response.ok && data) return { status: "ready", data };
    return { status: "unavailable" };
  } catch {
    return { status: "unavailable" };
  }
}

function createBlockClient(id: string) {
  return createServerApiClient({
    tags: [`home:block:${id}`],
    revalidate: 60,
  });
}

export function getHomeLayout() {
  return readHomeResponse(createServerApiClient().GET("/v1/home"));
}

export function getHeroBanner(id: string) {
  return readHomeResponse(
    createBlockClient(id).GET("/v1/home/blocks/hero_banner"),
  );
}

export function getDeals(id: string) {
  return readHomeResponse(createBlockClient(id).GET("/v1/home/blocks/deals"));
}

export function getBestsellers(id: string) {
  return readHomeResponse(
    createBlockClient(id).GET("/v1/home/blocks/bestsellers"),
  );
}

export function getHomepageGames(id: string) {
  return readHomeResponse(
    createBlockClient(id).GET("/v1/products", {
      params: {
        query: {
          type: ["game"],
          min_price_cents: 0,
          sort: "newest",
          page_size: 4,
        },
      },
    }),
  );
}

export function getNewReleases(id: string) {
  return readHomeResponse(
    createBlockClient(id).GET("/v1/home/blocks/new_releases"),
  );
}

export function getCategoryTiles(id: string) {
  return readHomeResponse(
    createBlockClient(id).GET("/v1/home/blocks/category_tiles"),
  );
}
