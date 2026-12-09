import { Footer } from "@repo/components/footer";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { CartProvider } from "@/features/cart";
import { CartLink } from "@/features/cart/cart-link";
import { catalogHref } from "@/features/catalog/catalog-state";
import { isCatalogPreview } from "@/lib/deployment";
import { AccountNavigation } from "./account-navigation";
import { StorefrontHeader } from "./storefront-header";
import "./globals.css";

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

export const metadata: Metadata = {
  title: "Eneba Marketplace",
  robots: isCatalogPreview() ? { index: false, follow: false } : undefined,
};

export default function RootLayout({ children }: { children: ReactNode }) {
  const preview = isCatalogPreview();
  const content = (
    <>
      <StorefrontHeader
        brand={brand}
        links={[store, giftCards]}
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

  return (
    <html lang="en" data-theme="dark">
      <body className="flex flex-col bg-background font-sans text-body text-foreground">
        {preview ? content : <CartProvider>{content}</CartProvider>}
      </body>
    </html>
  );
}
