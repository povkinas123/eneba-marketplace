import type { Metadata } from "next";
import { StorePage } from "@/features/catalog/store-page";

export const metadata: Metadata = {
  title: "Store | Eneba Marketplace",
};

export default function CatalogPage({ searchParams }: PageProps<"/store">) {
  return <StorePage searchParams={searchParams} />;
}
