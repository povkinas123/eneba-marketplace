"use server";

import { updateTag } from "next/cache";
import { createServerApiClient } from "@/lib/api/server";
import { resolveCartSession, type CartSession } from "./cart-session";
import type {
  CartActionResult,
  CartChange,
  CartIntent,
  UpdateCartLine,
} from "./cart-types";
import { buildCartSelection, parseCartLines, parseOfferId } from "./guest-cart";

type CartSelection = {
  source: "guest" | "account";
  lines: CartIntent[];
};

const unavailable = "We couldn’t refresh your cart. Try again.";

function cartFailure(status: number) {
  if (status === 401) return "Sign in again to update your cart.";
  if (status === 404) return "This offer is no longer available.";
  if (status === 422) return "This selection exceeds the cart limits.";
  return unavailable;
}

function cartTag(session: CartSession) {
  return "cart:" + session.profileId;
}

function withBaselines(
  lines: { offer_id: string; quantity: number }[],
  previous: readonly CartIntent[],
): CartIntent[] {
  const prices = new Map(
    previous.map((line) => [line.offerId, line.lastQuotedUnitPriceCents]),
  );
  return lines.map(({ offer_id: offerId, quantity }) => {
    const price = prices.get(offerId);
    return price === undefined
      ? { offerId, quantity }
      : { offerId, quantity, lastQuotedUnitPriceCents: price };
  });
}

async function priceCart(selection: CartSelection): Promise<CartActionResult> {
  const { lines } = selection;
  const recovery =
    selection.source === "account"
      ? { selection: { source: "account" as const, lines } }
      : {};

  try {
    const api = createServerApiClient();
    const { data, response } = await api.POST("/v1/cart/quote", {
      body: {
        lines: lines.map((line) => ({
          offer_id: line.offerId,
          quantity: line.quantity,
          expected_unit_price_cents: line.lastQuotedUnitPriceCents,
        })),
      },
    });

    if (!data) {
      return {
        status: "error",
        message: cartFailure(response.status),
        ...recovery,
      };
    }

    return {
      status: "ok",
      selection,
      quote: {
        currency: data.currency,
        subtotalCents: data.subtotal_cents,
        hasUnavailableLines: data.has_unavailable_lines,
        lines: data.lines.map((line) => ({
          offerId: line.offer_id,
          quantity: line.quantity,
          availableQuantity: line.available_quantity,
          unitPriceCents: line.unit_price_cents,
          previousUnitPriceCents: line.expected_unit_price_cents,
          lineTotalCents: line.line_subtotal_cents,
          productName: line.product?.name ?? null,
          productSlug: line.product?.slug ?? null,
          productPlatform: line.product?.platform ?? null,
          productRegion: line.product?.region ?? null,
          productImageUrl: line.product?.image_url ?? null,
          sellerName: line.seller?.name ?? null,
          sellerSlug: line.seller?.slug ?? null,
          status: line.status,
          priceChanged: line.price_changed,
        })),
      },
    };
  } catch {
    return { status: "error", message: unavailable, ...recovery };
  }
}

export async function quoteCart(
  current: readonly CartIntent[],
): Promise<CartActionResult> {
  const lines = parseCartLines(current);
  if (!lines) return { status: "error", message: "This cart is invalid." };

  try {
    const session = await resolveCartSession();
    if (!session) return await priceCart({ source: "guest", lines });

    const api = createServerApiClient({
      tags: [cartTag(session)],
      revalidate: 60,
    });
    const { data, response } = await api.GET("/v1/cart", {
      headers: { authorization: session.authorization },
    });
    return data
      ? await priceCart({
          source: "account",
          lines: withBaselines(data.lines, lines),
        })
      : { status: "error", message: cartFailure(response.status) };
  } catch {
    return { status: "error", message: unavailable };
  }
}

async function changeAccountCart(
  session: CartSession,
  current: CartIntent[],
  change: CartChange,
): Promise<CartActionResult> {
  const offerId = parseOfferId(
    change.kind === "remove" ? change.offerId : change.line.offerId,
  );
  if (!offerId) return { status: "error", message: "This offer is invalid." };

  const options = { headers: { authorization: session.authorization } };
  const params = { path: { offerId } };
  const api = createServerApiClient();
  if (change.kind === "remove") {
    const { data, response } = await api.DELETE("/v1/cart/items/{offerId}", {
      ...options,
      params,
    });
    if (!data)
      return { status: "error", message: cartFailure(response.status) };

    updateTag(cartTag(session));
    return priceCart({
      source: "account",
      lines: withBaselines(data.lines, current),
    });
  }

  const [line] = parseCartLines([change.line]) ?? [];
  if (!line)
    return { status: "error", message: "Enter a quantity from 1 to 99." };

  const { data, response } =
    change.kind === "add"
      ? await api.POST("/v1/cart/items", {
          ...options,
          body: {
            offer_id: offerId,
            quantity: line.quantity,
          },
        })
      : await api.PUT("/v1/cart/items/{offerId}", {
          ...options,
          params,
          body: { quantity: line.quantity },
        });
  if (!data) return { status: "error", message: cartFailure(response.status) };

  updateTag(cartTag(session));
  const previous = current.some((item) => item.offerId === offerId)
    ? current
    : [...current, line];
  return priceCart({
    source: "account",
    lines: withBaselines(data.lines, previous),
  });
}

async function mutateCart(
  current: readonly CartIntent[],
  change: CartChange,
): Promise<CartActionResult> {
  const lines = parseCartLines(current);
  if (!lines) return { status: "error", message: "This cart is invalid." };

  try {
    const session = await resolveCartSession();
    if (session) return await changeAccountCart(session, lines, change);

    const result = buildCartSelection(lines, change);
    return "error" in result
      ? { status: "error", message: result.error }
      : await priceCart({ source: "guest", lines: result.lines });
  } catch {
    return { status: "error", message: unavailable };
  }
}

export async function addToCart(
  current: readonly CartIntent[],
  line: CartIntent,
) {
  return mutateCart(current, { kind: "add", line });
}

export async function updateLine(
  current: readonly CartIntent[],
  line: UpdateCartLine,
) {
  return mutateCart(current, { kind: "update", line });
}

export async function removeLine(
  current: readonly CartIntent[],
  offerId: string,
) {
  return mutateCart(current, { kind: "remove", offerId });
}
