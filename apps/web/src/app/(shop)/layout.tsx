import { Footer } from "@repo/components/footer";
import type { ReactNode } from "react";
import { CartLink } from "@/features/cart/cart-link";
import { catalogHref } from "@/features/catalog/catalog-state";
import { isCatalogPreview } from "@/lib/deployment";
import { AccountNavigation } from "../account-navigation";
import { StorefrontHeader } from "../storefront-header";

const brand = { label: "Eneba Marketplace", href: "/" };
const store = { label: "Store", href: "/store" };
const giftCards = {
  label: "Gift cards",
  href: catalogHref(store.href, { type: ["gift_card"] }),
};
const browse = {
  label: "Browse",
  links: [
    store,
    { label: "Games", href: catalogHref(store.href, { type: ["game"] }) },
    giftCards,
  ],
};
const account = {
  label: "Your account",
  links: [
    { label: "My account", href: "/account" },
    { label: "Orders", href: "/account/orders" },
    { label: "Game keys", href: "/account/keys" },
  ],
};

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
        groups={preview ? [browse] : [browse, account]}
        legal={
          <p>
            © {new Date().getUTCFullYear()} {brand.label}
          </p>
        }
      />
    </>
  );
}
