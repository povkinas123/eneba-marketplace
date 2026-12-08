import { permanentRedirect } from "next/navigation";
import { productPath } from "@/lib/product-path";

export default async function LegacyProductPage({
  params,
}: PageProps<"/product/[slug]">) {
  const { slug } = await params;
  permanentRedirect(productPath(slug));
}
