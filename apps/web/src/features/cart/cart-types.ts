export type CartIntent = {
  offerId: string;
  quantity: number;
  lastQuotedUnitPriceCents?: number;
};

export type PricedCartLine = {
  offerId: string;
  quantity: number;
  availableQuantity: number;
  unitPriceCents: number | null;
  previousUnitPriceCents: number | null;
  lineTotalCents: number | null;
  productName: string | null;
  productSlug: string | null;
  productPlatform: string | null;
  productRegion: string | null;
  productImageUrl: string | null;
  sellerName: string | null;
  sellerSlug: string | null;
  status: "available" | "insufficient_stock" | "out_of_stock" | "unavailable";
  priceChanged: boolean;
};

export type CartQuote = {
  currency: "EUR";
  subtotalCents: number;
  hasUnavailableLines: boolean;
  lines: PricedCartLine[];
};

type AccountSelection = {
  source: "account";
  lines: CartIntent[];
};

export type CartActionResult =
  | {
      status: "ok";
      quote: CartQuote;
      selection: { source: "guest"; lines: CartIntent[] } | AccountSelection;
    }
  | { status: "error"; message: string; selection?: AccountSelection };

export type UpdateCartLine = Pick<CartIntent, "offerId" | "quantity">;

export type CartChange =
  | { kind: "add"; line: CartIntent }
  | { kind: "update"; line: UpdateCartLine }
  | { kind: "remove"; offerId: string };

export type CartMergeResult =
  | { status: "merged"; lines: CartIntent[] }
  | { status: "rejected"; message: string; guestQuote?: CartQuote }
  | { status: "conflict" | "retry"; message: string };
