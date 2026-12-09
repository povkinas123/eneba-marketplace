"use client";

import {
  Header,
  HeaderLinks,
  type HeaderProps,
  type NavigationLink,
} from "@repo/components/header";
import { usePathname, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { SearchInput } from "@/features/search/search-input";

type StorefrontHeaderProps = Pick<HeaderProps, "brand" | "actions"> & {
  giftCardsHref: string;
};

function StoreLinks({
  links,
  giftCardsHref,
}: {
  links: readonly NavigationLink[];
  giftCardsHref: string;
}) {
  const types = useSearchParams().getAll("type");
  const currentHref =
    types.includes("gift_card") && !types.includes("game")
      ? giftCardsHref
      : "/store";

  return (
    <HeaderLinks
      links={links.map((link) => ({
        ...link,
        current: link.href === currentHref,
      }))}
    />
  );
}

export function StorefrontHeader({
  brand,
  actions,
  giftCardsHref,
}: StorefrontHeaderProps) {
  const pathname = usePathname();
  const links = [
    { label: "Store", href: "/store" },
    { label: "Gift cards", href: giftCardsHref },
  ];

  return (
    <Header
      brand={brand}
      navigation={
        pathname === "/store" ? (
          <Suspense fallback={<HeaderLinks links={links} />}>
            <StoreLinks links={links} giftCardsHref={giftCardsHref} />
          </Suspense>
        ) : (
          <HeaderLinks links={links} />
        )
      }
      search={pathname === "/" ? undefined : <SearchInput />}
      actions={actions}
    />
  );
}
