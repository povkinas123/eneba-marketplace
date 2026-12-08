import { getSessionCookie } from "better-auth/cookies";
import { NextResponse, type NextRequest } from "next/server";
import { authPath, safeReturnTo } from "@/lib/auth/return-to";

export function proxy(request: NextRequest) {
  if (getSessionCookie(request)) return NextResponse.next();

  const { pathname, search, searchParams, origin } = request.nextUrl;
  const returnTo =
    pathname === "/auth/complete"
      ? safeReturnTo(searchParams.get("returnTo"))
      : pathname + search;
  return NextResponse.redirect(new URL(authPath("/sign-in", returnTo), origin));
}

export const config = {
  matcher: ["/account/:path*", "/auth/complete"],
};
