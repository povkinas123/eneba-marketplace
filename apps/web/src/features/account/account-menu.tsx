"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const links = [
  { href: "/account", label: "Profile" },
  { href: "/account/sessions", label: "Sessions" },
  { href: "/account/orders", label: "Orders" },
  { href: "/account/keys", label: "My keys" },
] as const;

export function AccountMenu() {
  const pathname = usePathname();

  return (
    <nav aria-label="Account" className="self-start">
      <ul className="flex flex-wrap gap-2 lg:grid">
        {links.map(({ href, label }) => {
          const exact = pathname === href;
          const active =
            exact || (href !== "/account" && pathname.startsWith(href + "/"));
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={exact ? "page" : active ? "location" : undefined}
                className="inline-flex min-h-11 items-center rounded-control border border-transparent px-3 text-label font-semibold hover:bg-surface-raised focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus aria-[current]:border-border aria-[current]:bg-surface-raised lg:flex"
              >
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
