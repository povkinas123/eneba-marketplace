"use client";

import { Header, type HeaderProps } from "@repo/components/header";
import { usePathname, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { SearchInput } from "@/features/search/search-input";

type StorefrontHeaderProps = Pick<HeaderProps, "brand" | "actions"> & {
  giftCardsHref: string;
};

function HeaderContent({
  brand,
  actions,
  giftCardsHref,
  homepage = false,
  current,
}: StorefrontHeaderProps & {
  homepage?: boolean;
  current?: "store" | "gift-cards";
}) {
  return (
    <Header
      brand={brand}
      links={[
        { label: "Store", href: "/store", current: current === "store" },
        {
          label: "Gift cards",
          href: giftCardsHref,
          current: current === "gift-cards",
        },
      ]}
      search={homepage ? undefined : <SearchInput />}
      actions={actions}
    />
  );
}

function StoreHeader(props: StorefrontHeaderProps) {
  const types = useSearchParams().getAll("type");
  const giftCardsOnly = types.includes("gift_card") && !types.includes("game");
  return (
    <HeaderContent
      {...props}
      current={giftCardsOnly ? "gift-cards" : "store"}
    />
  );
}

export function StorefrontHeader(props: StorefrontHeaderProps) {
  const pathname = usePathname();

  if (pathname === "/store") {
    return (
      <Suspense fallback={<HeaderContent {...props} />}>
        <StoreHeader {...props} />
      </Suspense>
    );
  }

  return <HeaderContent {...props} homepage={pathname === "/"} />;
}
