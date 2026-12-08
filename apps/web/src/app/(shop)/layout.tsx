import { Footer } from "@repo/components/footer";
import { Header } from "@repo/components/header";
import type { ReactNode } from "react";
import { CartLink } from "@/features/cart/cart-link";
import { SearchInput } from "@/features/search/search-input";
import { isCatalogPreview } from "@/lib/deployment";
import { AccountNavigation } from "../account-navigation";

const brand = { label: "Eneba Marketplace", href: "/" };

export default function ShopLayout({ children }: { children: ReactNode }) {
  const preview = isCatalogPreview();
  return (
    <>
      <Header
        brand={brand}
        links={[{ label: "Store", href: "/store" }]}
        search={<SearchInput />}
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
