import { Footer } from "@repo/components/footer";
import type { ReactNode } from "react";
import { CartLink } from "@/features/cart/cart-link";
import { catalogHref } from "@/features/catalog/catalog-state";
import { isCatalogPreview } from "@/lib/deployment";
import { AccountNavigation } from "../account-navigation";
import { StorefrontHeader } from "../storefront-header";

const brand = { label: "Eneba Marketplace", href: "/" };

export default function ShopLayout({ children }: { children: ReactNode }) {
  const preview = isCatalogPreview();
  return (
    <>
      <StorefrontHeader
        brand={brand}
        links={[
          { label: "Store", href: "/store" },
          {
            label: "Gift cards",
            href: catalogHref("/store", { type: ["gift_card"] }),
          },
        ]}
        actions={
          preview ? undefined : (
            <>
              <AccountNavigation />
              <CartLink />
            </>
          )
        }
      />
      {children}
      <Footer
        brand={brand}
        groups={[
          {
            label: "Development",
            links: [{ label: "API health", href: "/health" }],
          },
        ]}
      />
    </>
  );
}
