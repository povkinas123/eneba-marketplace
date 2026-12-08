"use client";

import {
  createContext,
  useContext,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { addToCart, quoteCart, removeLine, updateLine } from "./actions";
import type {
  CartActionResult,
  CartIntent,
  CartQuote,
  UpdateCartLine,
} from "./cart-types";
import { guestCartKey, parseGuestCart, type GuestCart } from "./guest-cart";

type CartSnapshot = {
  lines: readonly CartIntent[];
  quote: CartQuote | null;
  phase: "loading" | "ready" | "error";
  pending: boolean;
  error: string | null;
};

const initialSnapshot: CartSnapshot = {
  lines: [],
  quote: null,
  phase: "loading",
  pending: false,
  error: null,
};

const storageError = "Cart storage is unavailable in this browser.";
const serviceError = "We couldn’t refresh your cart. Try again.";

function readStorage() {
  try {
    return {
      available: true,
      serialized: window.localStorage.getItem(guestCartKey),
    };
  } catch {
    return { available: false, serialized: null };
  }
}

function acceptPrices(lines: CartIntent[], quote: CartQuote) {
  const prices = new Map(
    quote.lines.map((line) => [line.offerId, line.unitPriceCents]),
  );
  return lines.map((line) => {
    const price = prices.get(line.offerId);
    return price != null && Number.isSafeInteger(price)
      ? { ...line, lastQuotedUnitPriceCents: price }
      : line;
  });
}

function withStorageLock<T>(task: () => Promise<T>) {
  const browser: Partial<Navigator> = navigator;
  return browser.locks?.request(guestCartKey, task) ?? task();
}

function createCartStore() {
  type Action = (lines: readonly CartIntent[]) => Promise<CartActionResult>;

  let state = initialSnapshot;
  let guestCart: GuestCart | null = null;
  let storedValue: string | null = null;
  let account = false;
  let hydrated = false;
  let pending = 0;
  let quoteRequested = false;
  let refresh: Promise<CartActionResult> | null = null;
  let queue = Promise.resolve();
  const listeners = new Set<() => void>();

  function publish(patch: Partial<CartSnapshot>) {
    state = { ...state, ...patch };
    for (const listener of listeners) listener();
  }

  function syncGuest(serialized: string | null) {
    storedValue = serialized;
    guestCart = parseGuestCart(serialized);
    publish({
      lines: guestCart?.lines ?? [],
      quote: null,
      phase: "ready",
      error: null,
    });
  }

  function hydrate() {
    if (hydrated) return;
    hydrated = true;
    const storage = readStorage();
    if (storage.available) {
      syncGuest(storage.serialized);
    } else {
      publish({ phase: "error", error: storageError });
    }
  }

  function fail(message: string): CartActionResult {
    publish({ quote: null, phase: "error", error: message });
    return { status: "error", message };
  }

  function applyAccountResult(result: CartActionResult) {
    account = true;
    if (result.status === "error") {
      publish({ lines: result.selection?.lines ?? state.lines });
      return fail(result.message);
    }
    publish({
      lines: acceptPrices(result.selection.lines, result.quote),
      quote: result.quote,
      phase: "ready",
      error: null,
    });
    return result;
  }

  function applyGuestResult(
    result: CartActionResult,
    storageAvailable: boolean,
  ) {
    if (result.status === "error") return fail(result.message);

    const lines = acceptPrices(result.selection.lines, result.quote);
    if (guestCart || lines.length) {
      if (!storageAvailable) return fail(storageError);

      const next = {
        version: 1 as const,
        id: guestCart?.id ?? crypto.randomUUID(),
        lines,
      };
      const serialized = JSON.stringify(next);
      if (serialized !== storedValue) {
        try {
          window.localStorage.setItem(guestCartKey, serialized);
        } catch {
          return fail(storageError);
        }
        storedValue = serialized;
      }
      guestCart = next;
    }

    publish({ lines, quote: result.quote, phase: "ready", error: null });
    return result;
  }

  async function run(action: Action) {
    hydrate();
    // On browsers without Web Locks, retry when another tab commits during a quote.
    for (let attempt = 0; attempt < 3; attempt++) {
      const before = readStorage();
      if (!account && before.available && before.serialized !== storedValue) {
        syncGuest(before.serialized);
      }

      const result = await action(state.lines);
      if (result.selection?.source === "account")
        return applyAccountResult(result);
      if (account && result.status === "error") return fail(result.message);
      if (account) {
        account = false;
        if (before.available) syncGuest(before.serialized);
        continue;
      }

      const after = readStorage();
      if (after.available && after.serialized !== before.serialized) {
        syncGuest(after.serialized);
        continue;
      }
      return applyGuestResult(result, after.available);
    }
    return fail("Your cart changed in another tab. Try again.");
  }

  function enqueue(action: Action) {
    pending++;
    publish({ pending: true });

    const request = queue.then(async () => {
      try {
        return await withStorageLock(() => run(action));
      } catch {
        return fail(serviceError);
      } finally {
        pending--;
        publish({ pending: pending > 0 });
      }
    });
    queue = request.then(() => undefined);
    return request;
  }

  function refreshQuote() {
    quoteRequested = true;
    if (refresh) return refresh;

    refresh = enqueue(quoteCart);
    void refresh.then(() => {
      refresh = null;
    });
    return refresh;
  }

  function onStorage(event: StorageEvent) {
    if (account || (event.key !== guestCartKey && event.key !== null)) return;
    const storage = readStorage();
    if (!storage.available || storage.serialized === storedValue) return;
    syncGuest(storage.serialized);
    if (quoteRequested && !pending) void refreshQuote();
  }

  return {
    getSnapshot: () => state,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      if (listeners.size === 1) window.addEventListener("storage", onStorage);
      hydrate();

      return () => {
        listeners.delete(listener);
        if (!listeners.size) window.removeEventListener("storage", onStorage);
      };
    },
    refreshQuote,
    addToCart: (line: CartIntent) => enqueue((lines) => addToCart(lines, line)),
    updateLine: (line: UpdateCartLine) =>
      enqueue((lines) => updateLine(lines, line)),
    removeLine: (offerId: string) =>
      enqueue((lines) => removeLine(lines, offerId)),
  };
}

const CartContext = createContext<ReturnType<typeof createCartStore> | null>(
  null,
);

export function CartProvider({ children }: { children: ReactNode }) {
  const [store] = useState(createCartStore);
  return <CartContext.Provider value={store}>{children}</CartContext.Provider>;
}

export function useCart() {
  const store = useContext(CartContext);
  if (!store) throw new Error("useCart must be used within CartProvider");

  const snapshot = useSyncExternalStore(
    store.subscribe,
    store.getSnapshot,
    () => initialSnapshot,
  );
  return {
    ...snapshot,
    refreshQuote: store.refreshQuote,
    addToCart: store.addToCart,
    updateLine: store.updateLine,
    removeLine: store.removeLine,
  };
}
