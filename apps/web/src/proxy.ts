import { getSessionCookie } from "better-auth/cookies";
import { NextResponse, type NextRequest } from "next/server";
import { authPath, safeReturnTo } from "@/lib/auth/return-to";
import { cleanCheckoutReturnPath } from "@/lib/checkout-paths";
import { isCatalogPreview } from "@/lib/deployment";

function checkoutResponse(response: NextResponse) {
  response.headers.set("Cache-Control", "no-store");
  response.headers.set("Referrer-Policy", "no-referrer");
  return response;
}

export function proxy(request: NextRequest) {
  if (isCatalogPreview()) {
    return new NextResponse(null, {
      status: 404,
      headers: {
        "Cache-Control": "no-store",
        "Referrer-Policy": "no-referrer",
      },
    });
  }

  const { pathname, search, searchParams, origin } = request.nextUrl;
  const checkout =
    pathname === "/checkout" || pathname.startsWith("/checkout/");
  const account = pathname === "/account" || pathname.startsWith("/account/");
  if (!checkout && !account && pathname !== "/auth/complete")
    return NextResponse.next();

  const path = pathname + search;

  const clean =
    pathname === "/checkout/complete"
      ? cleanCheckoutReturnPath(searchParams)
      : null;
  if (clean) {
    // Next app-router requests carry an internal request cache key.
    const businessQuery = new URLSearchParams(searchParams);
    businessQuery.delete("_rsc");
    const query = businessQuery.toString();
    if (clean !== pathname + (query ? `?${query}` : "")) {
      return checkoutResponse(
        NextResponse.redirect(new URL(clean, origin), 303),
      );
    }
  }

  if (getSessionCookie(request)) {
    const response = NextResponse.next();
    return checkout ? checkoutResponse(response) : response;
  }

  const returnTo =
    pathname === "/auth/complete"
      ? safeReturnTo(searchParams.get("returnTo"))
      : (clean ?? path);
  const response = NextResponse.redirect(
    new URL(authPath("/sign-in", returnTo), origin),
  );
  return checkout ? checkoutResponse(response) : response;
}

export const config = {
  matcher: [
    "/account/:path*",
    "/auth/complete",
    "/cart/:path*",
    "/checkout/:path*",
    "/forgot-password",
    "/reset-password",
    "/sign-in",
    "/sign-up",
    "/verify-email",
  ],
};
