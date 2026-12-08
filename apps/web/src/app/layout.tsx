import { Footer } from "@repo/components/footer";
import { Header } from "@repo/components/header";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

const brand = { label: "Eneba Marketplace", href: "/" };

export const metadata: Metadata = {
  title: "Eneba Marketplace",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" data-theme="dark">
      <body className="flex flex-col bg-background font-sans text-body text-foreground">
        <Header
          brand={brand}
          links={[
            { label: "Featured", href: "/#featured" },
            { label: "API health", href: "/#api-health" },
          ]}
        />
        {children}
        <Footer
          brand={brand}
          groups={[
            {
              label: "Marketplace",
              links: [{ label: "Featured game", href: "/#featured" }],
            },
            {
              label: "Development",
              links: [{ label: "API health", href: "/#api-health" }],
            },
          ]}
        />
      </body>
    </html>
  );
}
