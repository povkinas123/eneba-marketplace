import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { quoteCart, updateLine } from "./actions";
import { CartProvider, useCart } from "./cart-provider";
import type { CartActionResult, CartIntent } from "./cart-types";
import { guestCartKey, parseGuestCart } from "./guest-cart";

vi.mock("./actions", () => ({
  addToCart: vi.fn(),
  quoteCart: vi.fn(),
  removeLine: vi.fn(),
  updateLine: vi.fn(),
}));

const cartId = "ef955eef-e295-4fc7-b1df-eed04c29fa2b";
const offerId = "773b5e80-b460-4a80-8c4e-eae1adc54aaf";
const savedLine = { offerId, quantity: 1, lastQuotedUnitPriceCents: 599 };

function priced(line: CartIntent, unitPriceCents = 599): CartActionResult {
  return {
    status: "ok",
    selection: { source: "guest", lines: [line] },
    quote: {
      currency: "EUR",
      hasUnavailableLines: false,
      lines: [
        {
          offerId: line.offerId,
          quantity: line.quantity,
          unitPriceCents,
          previousUnitPriceCents: line.lastQuotedUnitPriceCents ?? null,
          priceChanged:
            line.lastQuotedUnitPriceCents !== undefined &&
            line.lastQuotedUnitPriceCents !== unitPriceCents,
          lineTotalCents: unitPriceCents * line.quantity,
          availableQuantity: 3,
          productName: "Orbit Workshop",
          productSlug: "orbit-workshop",
          productImageUrl: null,
          productPlatform: "Nintendo Switch",
          productRegion: "Global",
          sellerName: "Demo Seller A",
          sellerSlug: "demo-extra-a",
          status: "available",
        },
      ],
      subtotalCents: unitPriceCents * line.quantity,
    },
  };
}

function storeLine(line: CartIntent) {
  window.localStorage.setItem(
    guestCartKey,
    JSON.stringify({ version: 1, id: cartId, lines: [line] }),
  );
}

function wrapper({ children }: { children: ReactNode }) {
  return <CartProvider>{children}</CartProvider>;
}

describe("cart provider", () => {
  afterEach(cleanup);

  beforeEach(() => {
    vi.resetAllMocks();
    window.localStorage.clear();
    storeLine(savedLine);
  });

  it("compares against the saved price before persisting the latest quote", async () => {
    const quote = vi.mocked(quoteCart);
    quote.mockResolvedValue(priced(savedLine, 649));
    const { result } = renderHook(useCart, { wrapper });

    await act(async () => {
      await result.current.refreshQuote();
    });

    expect(quote).toHaveBeenCalledWith([savedLine]);
    expect(result.current.quote?.lines[0]?.priceChanged).toBe(true);
    expect(result.current.quote?.lines[0]?.previousUnitPriceCents).toBe(599);
    expect(
      parseGuestCart(window.localStorage.getItem(guestCartKey))?.lines,
    ).toEqual([{ ...savedLine, lastQuotedUnitPriceCents: 649 }]);
  });

  it("withholds the previous subtotal if an update fails and retains the intent", async () => {
    vi.mocked(quoteCart).mockResolvedValue(priced(savedLine));
    vi.mocked(updateLine).mockResolvedValue({
      status: "error",
      message: "We couldn’t refresh your cart. Try again.",
    });
    const { result } = renderHook(useCart, { wrapper });

    await act(async () => {
      await result.current.refreshQuote();
    });
    expect(result.current.quote?.subtotalCents).toBe(599);

    await act(async () => {
      await result.current.updateLine({ offerId, quantity: 2 });
    });

    expect(result.current.quote).toBeNull();
    expect(result.current.phase).toBe("error");
    expect(result.current.lines).toEqual([savedLine]);
    expect(
      parseGuestCart(window.localStorage.getItem(guestCartKey))?.lines,
    ).toEqual([savedLine]);
  });

  it("requotes another tab's updated quantity instead of applying an older quote", async () => {
    const pending = Promise.withResolvers<CartActionResult>();
    const updatedLine = { ...savedLine, quantity: 3 };
    const quote = vi
      .mocked(quoteCart)
      .mockReturnValueOnce(pending.promise)
      .mockResolvedValueOnce(priced(updatedLine));
    const { result } = renderHook(useCart, { wrapper });

    let request: Promise<CartActionResult> | undefined;
    act(() => {
      request = result.current.refreshQuote();
    });
    await waitFor(() => {
      expect(quote).toHaveBeenCalledWith([savedLine]);
    });

    await act(async () => {
      storeLine(updatedLine);
      window.dispatchEvent(new StorageEvent("storage", { key: guestCartKey }));
      pending.resolve(priced(savedLine));
      await request;
    });

    expect(quote).toHaveBeenLastCalledWith([updatedLine]);
    expect(result.current.lines).toEqual([updatedLine]);
    expect(result.current.quote?.subtotalCents).toBe(1797);
    expect(
      parseGuestCart(window.localStorage.getItem(guestCartKey))?.lines,
    ).toEqual([updatedLine]);
  });
});
