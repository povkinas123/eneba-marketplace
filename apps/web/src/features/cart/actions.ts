"use server";

import {
  createAuthenticatedServerApiClient,
  createServerApiClient,
} from "@/lib/api/server";
import { getAuthSession } from "@/lib/auth/server";
import { isCatalogPreview } from "@/lib/deployment";
import { productImageUrl } from "@/lib/product-image";
import type {
  CartActionResult,
  CartChange,
  CartIntent,
  CartMergeResult,
  UpdateCartLine,
} from "./cart-types";
import {
  buildCartSelection,
  parseCartLines,
  parseGuestCart,
  parseOfferId,
} from "./guest-cart";

type CartSelection = {
  source: "guest" | "account";
  lines: CartIntent[];
};

const unavailable = "We couldn’t refresh your cart. Try again.";
const previewUnavailable = "Cart is unavailable in catalog previews.";

function cartFailure(status: number) {
  if (status === 401) return "Sign in again to update your cart.";
  if (status === 404) return "This offer is no longer available.";
  if (status === 422) return "This selection exceeds the cart limits.";
  return unavailable;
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
          productImageUrl: productImageUrl(line.product),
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
  if (isCatalogPreview())
    return { status: "error", message: previewUnavailable };

  const lines = parseCartLines(current);
  if (!lines) return { status: "error", message: "This cart is invalid." };

  try {
    const api = await createAuthenticatedServerApiClient();
    if (!api) return await priceCart({ source: "guest", lines });

    const { data, response } = await api.GET("/v1/cart");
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
  api: NonNullable<
    Awaited<ReturnType<typeof createAuthenticatedServerApiClient>>
  >,
  current: CartIntent[],
  change: CartChange,
): Promise<CartActionResult> {
  const offerId = parseOfferId(
    change.kind === "remove" ? change.offerId : change.line.offerId,
  );
  if (!offerId) return { status: "error", message: "This offer is invalid." };

  const params = { path: { offerId } };
  if (change.kind === "remove") {
    const { data, response } = await api.DELETE("/v1/cart/items/{offerId}", {
      params,
    });
    if (!data)
      return { status: "error", message: cartFailure(response.status) };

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
          body: {
            offer_id: offerId,
            quantity: line.quantity,
          },
        })
      : await api.PUT("/v1/cart/items/{offerId}", {
          params,
          body: { quantity: line.quantity },
        });
  if (!data) return { status: "error", message: cartFailure(response.status) };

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
  expectedUserId?: string | null,
): Promise<CartActionResult> {
  if (isCatalogPreview())
    return { status: "error", message: previewUnavailable };

  const lines = parseCartLines(current);
  if (!lines) return { status: "error", message: "This cart is invalid." };

  try {
    if (expectedUserId !== undefined) {
      const session = await getAuthSession();
      if ((session?.user.id ?? null) !== expectedUserId) {
        return { status: "error", message: "Your session changed. Try again." };
      }
    }
    const api =
      expectedUserId === null
        ? null
        : await createAuthenticatedServerApiClient();
    if (api) return await changeAccountCart(api, lines, change);
    if (expectedUserId)
      return { status: "error", message: "Sign in again to update your cart." };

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
  expectedUserId?: string | null,
) {
  return mutateCart(current, { kind: "add", line }, expectedUserId);
}

export async function updateLine(
  current: readonly CartIntent[],
  line: UpdateCartLine,
  expectedUserId?: string | null,
) {
  return mutateCart(current, { kind: "update", line }, expectedUserId);
}

export async function removeLine(
  current: readonly CartIntent[],
  offerId: string,
  expectedUserId?: string | null,
) {
  return mutateCart(current, { kind: "remove", offerId }, expectedUserId);
}

export async function mergeGuestCart(
  snapshot: string,
  expectedUserId: string,
): Promise<CartMergeResult> {
  if (isCatalogPreview())
    return { status: "rejected", message: previewUnavailable };

  const guest =
    typeof snapshot === "string" && snapshot.length <= 8192
      ? parseGuestCart(snapshot)
      : null;
  if (!guest?.lines.length)
    return { status: "rejected", message: "This guest cart is invalid." };

  try {
    const session = await getAuthSession();
    if (session?.user.id !== expectedUserId) {
      return { status: "retry", message: "Sign in again to merge your cart." };
    }
    const api = await createAuthenticatedServerApiClient();
    if (!api)
      return { status: "retry", message: "Sign in again to merge your cart." };

    const { data, response } = await api.POST("/v1/cart/merge", {
      body: {
        guest_cart_id: guest.id,
        lines: guest.lines.map(({ offerId, quantity }) => ({
          offer_id: offerId,
          quantity,
        })),
      },
    });
    if (data) {
      return {
        status: "merged",
        lines: withBaselines(data.lines, guest.lines),
      };
    }
    if (response.status === 409) {
      return {
        status: "conflict",
        message:
          "A previous version of this guest cart was added. Review your account cart before adding these items again.",
      };
    }
    if (response.status === 404 || response.status === 422) {
      const preview = await priceCart({ source: "guest", lines: guest.lines });
      return {
        status: "rejected",
        message: cartFailure(response.status),
        guestQuote: preview.status === "ok" ? preview.quote : undefined,
      };
    }
    return { status: "retry", message: cartFailure(response.status) };
  } catch {
    return { status: "retry", message: unavailable };
  }
}
