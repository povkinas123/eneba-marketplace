const applicationOrigin = "https://marketplace.invalid";

export function safeReturnTo(value: unknown, fallback = "/account") {
  if (
    typeof value !== "string" ||
    !value.startsWith("/") ||
    value.startsWith("//")
  ) {
    return fallback;
  }

  try {
    const url = new URL(value, applicationOrigin);
    if (url.origin !== applicationOrigin || url.pathname.startsWith("//")) {
      return fallback;
    }
    return url.pathname + url.search + url.hash;
  } catch {
    return fallback;
  }
}

export function authPath(
  path: "/sign-in" | "/sign-up" | "/verify-email" | "/auth/complete",
  returnTo: string,
) {
  return (
    path +
    "?" +
    new URLSearchParams({ returnTo: safeReturnTo(returnTo) }).toString()
  );
}
