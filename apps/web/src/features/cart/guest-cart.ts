import type { CartChange, CartIntent } from "./cart-types";

export const guestCartKey = "eneba:cart";
export const maxCartLines = 50;
export const maxCartQuantity = 99;

const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const nilUuid = "00000000-0000-0000-0000-000000000000";

export type GuestCart = {
  version: 1;
  id: string;
  lines: CartIntent[];
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export function parseOfferId(value: unknown): string | null {
  return typeof value === "string" && value !== nilUuid && uuid.test(value)
    ? value.toLowerCase()
    : null;
}

function parseLine(value: unknown): CartIntent | null {
  if (!isRecord(value)) return null;

  const offerId = parseOfferId(value.offerId);
  const quantity = value.quantity;
  const price = value.lastQuotedUnitPriceCents;
  if (
    offerId === null ||
    typeof quantity !== "number" ||
    !Number.isInteger(quantity) ||
    quantity < 1 ||
    quantity > maxCartQuantity ||
    (price !== undefined &&
      (typeof price !== "number" || !Number.isSafeInteger(price) || price < 0))
  ) {
    return null;
  }

  return price === undefined
    ? { offerId, quantity }
    : { offerId, quantity, lastQuotedUnitPriceCents: price };
}

export function parseCartLines(value: unknown): CartIntent[] | null {
  if (!Array.isArray(value) || value.length > maxCartLines) return null;

  const result: CartIntent[] = [];
  const seen = new Set<string>();
  for (const entry of value) {
    const line = parseLine(entry);
    if (!line || seen.has(line.offerId)) return null;
    result.push(line);
    seen.add(line.offerId);
  }
  return result;
}

export function parseGuestCart(value: string | null): GuestCart | null {
  if (value === null) return null;

  try {
    const payload: unknown = JSON.parse(value);
    if (!isRecord(payload) || payload.version !== 1) return null;

    const id = parseOfferId(payload.id);
    const lines = parseCartLines(payload.lines);
    return id && lines ? { version: 1, id, lines } : null;
  } catch {
    return null;
  }
}

export function buildCartSelection(
  current: readonly CartIntent[],
  change: CartChange,
): { lines: CartIntent[] } | { error: string } {
  const offerId = parseOfferId(
    change.kind === "remove" ? change.offerId : change.line.offerId,
  );
  if (!offerId) return { error: "This offer is invalid." };

  const existing = current.find((line) => line.offerId === offerId);
  if (change.kind === "remove") {
    return { lines: current.filter((line) => line.offerId !== offerId) };
  }

  const line = parseLine(change.line);
  if (!line) return { error: "Enter a quantity from 1 to 99." };

  if (!existing) {
    if (change.kind === "update") {
      return { error: "This offer is no longer in your cart." };
    }
    if (current.length >= maxCartLines) {
      return { error: "A cart can contain up to 50 distinct offers." };
    }
    return { lines: [...current, line] };
  }

  const quantity =
    change.kind === "add" ? existing.quantity + line.quantity : line.quantity;
  if (quantity > maxCartQuantity) {
    return { error: "Add up to 99 units of the same offer." };
  }

  return {
    lines: current.map((item) =>
      item.offerId === offerId ? { ...item, quantity } : item,
    ),
  };
}
