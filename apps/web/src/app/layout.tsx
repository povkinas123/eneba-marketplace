import { Footer } from "@repo/components/footer";
import { Header } from "@repo/components/header";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { CartProvider } from "@/features/cart";
import { CartLink } from "@/features/cart/cart-link";
import { SearchInput } from "@/features/search/search-input";
import { AccountNavigation } from "./account-navigation";
import "./globals.css";

const brand = { label: "Eneba Marketplace", href: "/" };

export const metadata: Metadata = {
  title: "Eneba Marketplace",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" data-theme="dark">
      <body className="flex flex-col bg-background font-sans text-body text-foreground">
        <CartProvider>
          <Header
            brand={brand}
            links={[{ label: "Store", href: "/store" }]}
            search={<SearchInput />}
            actions={
              <>
                <AccountNavigation />
                <CartLink />
              </>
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
        </CartProvider>
      </body>
    </html>
  );
}
