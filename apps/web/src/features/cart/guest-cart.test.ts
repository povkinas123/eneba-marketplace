import { describe, expect, it } from "vitest";
import {
  buildCartSelection,
  parseCartLines,
  parseGuestCart,
} from "./guest-cart";

const cartId = "ef955eef-e295-4fc7-b1df-eed04c29fa2b";
const firstOffer = "773b5e80-b460-4a80-8c4e-eae1adc54aaf";
const secondOffer = "ac9d3afe-2dff-4151-b221-2cb3f1cd97f2";

describe("guest cart", () => {
  it("reads a versioned intent including a zero price baseline", () => {
    const snapshot = {
      version: 1,
      id: cartId,
      lines: [
        { offerId: firstOffer, quantity: 1, lastQuotedUnitPriceCents: 0 },
      ],
    };
    expect(parseGuestCart(JSON.stringify(snapshot))).toEqual(snapshot);
  });

  it("ignores malformed snapshots and unknown versions", () => {
    expect(parseGuestCart("{")).toBeNull();
    expect(
      parseGuestCart(JSON.stringify({ version: 2, id: cartId, lines: [] })),
    ).toBeNull();
    expect(
      parseGuestCart(
        JSON.stringify({
          version: 1,
          id: "00000000-0000-0000-0000-000000000000",
          lines: [],
        }),
      ),
    ).toBeNull();
  });

  it("rejects duplicate offers, missing IDs, and quantities outside the API limits", () => {
    const line = { offerId: firstOffer, quantity: 1 };
    expect(
      parseCartLines([line, { ...line, offerId: firstOffer.toUpperCase() }]),
    ).toBeNull();
    expect(
      parseCartLines([
        { ...line, offerId: "00000000-0000-0000-0000-000000000000" },
      ]),
    ).toBeNull();
    expect(parseCartLines([{ ...line, quantity: 0 }])).toBeNull();
    expect(parseCartLines([{ ...line, quantity: 100 }])).toBeNull();
    expect(parseCartLines([{ ...line, quantity: 1.5 }])).toBeNull();
  });

  it("increments an exact offer and preserves its price baseline", () => {
    const sellerA = {
      offerId: firstOffer,
      quantity: 1,
      lastQuotedUnitPriceCents: 599,
    };
    const sellerB = {
      offerId: secondOffer,
      quantity: 2,
      lastQuotedUnitPriceCents: 699,
    };
    const current = [sellerA, sellerB];

    expect(
      buildCartSelection(current, {
        kind: "add",
        line: { ...sellerB, quantity: 1, lastQuotedUnitPriceCents: 799 },
      }),
    ).toEqual({ lines: [sellerA, { ...sellerB, quantity: 3 }] });
    expect(
      buildCartSelection(current, {
        kind: "update",
        line: { offerId: firstOffer, quantity: 5 },
      }),
    ).toEqual({ lines: [{ ...sellerA, quantity: 5 }, sellerB] });
    expect(
      buildCartSelection(current, { kind: "remove", offerId: firstOffer }),
    ).toEqual({
      lines: [sellerB],
    });
  });
});
