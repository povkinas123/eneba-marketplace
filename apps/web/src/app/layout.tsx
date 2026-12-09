import type { Metadata } from "next";
import type { ReactNode } from "react";
import { CartProvider } from "@/features/cart";
import { isCatalogPreview } from "@/lib/deployment";
import "./globals.css";

export const metadata: Metadata = {
  title: "Eneba Marketplace",
  robots: isCatalogPreview() ? { index: false, follow: false } : undefined,
};

export default function RootLayout({ children }: { children: ReactNode }) {
  const preview = isCatalogPreview();
  return (
    <html lang="en" data-theme="dark">
      <body className="flex flex-col bg-background font-sans text-body text-foreground">
        {preview ? children : <CartProvider>{children}</CartProvider>}
      </body>
    </html>
  );
}
