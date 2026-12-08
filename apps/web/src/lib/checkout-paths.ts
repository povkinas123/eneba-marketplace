import { parseUuid } from "./uuid";

export function checkoutCompletePath(attemptId: string) {
  return `/checkout/complete?attempt=${encodeURIComponent(attemptId)}`;
}

export function cleanCheckoutReturnPath(search: URLSearchParams) {
  const values = search.getAll("attempt");
  const attempt = values.length === 1 ? parseUuid(values[0]) : null;
  return attempt ? checkoutCompletePath(attempt) : "/checkout/complete";
}
