"use client";

import { Header, type HeaderProps } from "@repo/components/header";
import { usePathname } from "next/navigation";
import { SearchInput } from "@/features/search/search-input";

export function StorefrontHeader({
  brand,
  links,
  actions,
}: Pick<HeaderProps, "brand" | "links" | "actions">) {
  const isHomepage = usePathname() === "/";

  return (
    <Header
      brand={brand}
      links={links}
      search={isHomepage ? undefined : <SearchInput />}
      actions={actions}
    />
  );
}
