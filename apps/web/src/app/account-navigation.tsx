"use client";

import Link from "next/link";
import { useEffect } from "react";
import { useCart } from "@/features/cart";
import { authClient } from "@/lib/auth/client";

export function AccountNavigation() {
  const { data, isPending, error } = authClient.useSession();
  const { setSessionUser } = useCart();
  const userId = data?.user.id ?? null;

  useEffect(() => {
    if (!isPending && !error) setSessionUser(userId);
  }, [error, isPending, setSessionUser, userId]);

  return (
    <Link
      href={userId ? "/account" : "/sign-in"}
      className="inline-flex min-h-11 shrink-0 items-center rounded-control px-2 text-label font-semibold hover:bg-surface-raised focus-visible:outline-2 focus-visible:outline-focus"
    >
      {userId ? "Account" : "Sign in"}
    </Link>
  );
}
