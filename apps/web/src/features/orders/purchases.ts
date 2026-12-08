import "server-only";

import type { paths } from "@eneba/api-client";
import { notFound, redirect } from "next/navigation";
import { createAuthenticatedServerApiClient } from "@/lib/api/server";
import { authPath } from "@/lib/auth/return-to";
import { getAuthSession } from "@/lib/auth/server";

export type OrdersPage =
  paths["/v1/me/orders"]["get"]["responses"][200]["content"]["application/json"];
export type Order =
  paths["/v1/me/orders/{orderId}"]["get"]["responses"][200]["content"]["application/json"];
export type KeysPage =
  paths["/v1/me/keys"]["get"]["responses"][200]["content"]["application/json"];

type PurchaseApi = NonNullable<
  Awaited<ReturnType<typeof createAuthenticatedServerApiClient>>
>;

async function readPurchase<T>(
  returnTo: string,
  read: (api: PurchaseApi) => Promise<{ data?: T; response: Response }>,
): Promise<T | null> {
  const signIn = authPath("/sign-in", returnTo);
  if (!(await getAuthSession())) redirect(signIn);

  const result = await (async () => {
    const api = await createAuthenticatedServerApiClient();
    return api ? await read(api) : null;
  })().catch(() => undefined);

  if (result === null) redirect(signIn);
  if (result?.response.status === 404) notFound();
  return result?.data ?? null;
}

export function getOrders(page: number) {
  return readPurchase<OrdersPage>(
    purchasePageHref("/account/orders", page),
    (api) => api.GET("/v1/me/orders", { params: { query: { page } } }),
  );
}

export function getOrder(orderId: string) {
  return readPurchase<Order>(`/account/orders/${orderId}`, (api) =>
    api.GET("/v1/me/orders/{orderId}", { params: { path: { orderId } } }),
  );
}

export function getKeys(page: number) {
  return readPurchase<KeysPage>(
    purchasePageHref("/account/keys", page),
    (api) => api.GET("/v1/me/keys", { params: { query: { page } } }),
  );
}

export const maxPurchasePage = 1_000_000;

export function readPurchasePage(value: string | string[] | undefined) {
  if (typeof value !== "string" || !/^\d+$/.test(value)) return 1;
  const page = Number(value);
  return page >= 1 && page <= maxPurchasePage ? page : 1;
}

export function purchasePageHref(path: string, page: number) {
  return page === 1 ? path : `${path}?page=${String(page)}`;
}
