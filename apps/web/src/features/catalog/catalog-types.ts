import type { components, paths } from "@eneba/api-client";

export type CatalogFacets = components["schemas"]["CatalogFacets"];
export type CatalogFacetOption = components["schemas"]["CatalogFacetOption"];
export type CatalogProductPage = components["schemas"]["CatalogProductPage"];

export type ProductDetail =
  paths["/v1/products/{slug}"]["get"]["responses"][200]["content"]["application/json"];

export type ProductOffer =
  paths["/v1/products/{slug}/offers"]["get"]["responses"][200]["content"]["application/json"]["offers"][number];
