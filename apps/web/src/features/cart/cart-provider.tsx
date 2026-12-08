"use client";

import {
  createContext,
  useContext,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { createBrowserApiClient } from "@/lib/api/browser";
import {
  addToCart,
  mergeGuestCart,
  quoteCart,
  removeLine,
  updateLine,
} from "./actions";
import type {
  CartActionResult,
  CartChange,
  CartMergeResult,
  CartIntent,
  CartQuote,
  UpdateCartLine,
} from "./cart-types";
import {
  buildCartSelection,
  guestCartKey,
  parseGuestCart,
  type GuestCart,
} from "./guest-cart";

type CartSnapshot = {
  lines: readonly CartIntent[];
  pendingGuestLines: readonly CartIntent[];
  quote: CartQuote | null;
  phase: "loading" | "ready" | "error";
  pending: boolean;
  error: string | null;
};

const initialSnapshot: CartSnapshot = {
  lines: [],
  pendingGuestLines: [],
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

async function withStorageLock<T>(task: () => T | Promise<T>): Promise<T> {
  const browser: Partial<Navigator> = navigator;
  return await (browser.locks?.request(guestCartKey, task) ?? task());
}

function createCartStore() {
  type Action = (lines: readonly CartIntent[]) => Promise<CartActionResult>;

  let state = initialSnapshot;
  let guestCart: GuestCart | null = null;
  let storedValue: string | null = null;
  let account = false;
  let sessionUserId: string | null | undefined;
  let identityVersion = 0;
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
      pendingGuestLines: [],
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

  function syncPendingGuestCart() {
    const storage = readStorage();
    if (storage.available) {
      publish({
        pendingGuestLines: parseGuestCart(storage.serialized)?.lines ?? [],
      });
    }
  }

  function applyAccountResult(
    result: CartActionResult,
    preserveBaselines = false,
  ) {
    account = true;
    syncPendingGuestCart();
    if (result.status === "error") {
      publish({ lines: result.selection?.lines ?? state.lines });
      return fail(result.message);
    }
    publish({
      lines: preserveBaselines
        ? result.selection.lines
        : acceptPrices(result.selection.lines, result.quote),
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

  const changedSession = {
    status: "error",
    message: "Your session changed. Try again.",
  } as const;

  async function run(action: Action, identity: number) {
    hydrate();
    // On browsers without Web Locks, retry when another tab commits during a quote.
    for (let attempt = 0; attempt < 3; attempt++) {
      const before = readStorage();
      if (!account && before.available && before.serialized !== storedValue) {
        syncGuest(before.serialized);
      }

      if (identity !== identityVersion) return changedSession;
      const result = await action(state.lines);
      if (identity !== identityVersion) return changedSession;
      if (result.selection?.source === "account")
        return applyAccountResult(result);
      if (account && result.status === "error") return fail(result.message);
      if (sessionUserId) return fail("Sign in again to update your cart.");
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

  function enqueueWork<T>(work: () => T | Promise<T>) {
    pending++;
    publish({ pending: true });

    const request = queue
      .then(() => withStorageLock(work))
      .finally(() => {
        pending--;
        publish({ pending: pending > 0 });
      });
    queue = request.then(
      () => undefined,
      () => undefined,
    );
    return request;
  }

  function enqueue(action: Action) {
    const identity = identityVersion;
    return enqueueWork(() => run(action, identity)).catch(() =>
      identity === identityVersion ? fail(serviceError) : changedSession,
    );
  }

  function loadAccount() {
    const identity = identityVersion;
    void enqueueWork(async () => {
      if (identity !== identityVersion) return;
      const { data } = await createBrowserApiClient().GET("/v1/cart");
      if (identity !== identityVersion) return;
      if (!data) {
        fail(serviceError);
        return;
      }
      const prices = new Map(
        state.lines.map((line) => [
          line.offerId,
          line.lastQuotedUnitPriceCents,
        ]),
      );
      const lines = data.lines.map(({ offer_id: offerId, quantity }) => {
        const price = prices.get(offerId);
        return price === undefined
          ? { offerId, quantity }
          : { offerId, quantity, lastQuotedUnitPriceCents: price };
      });
      publish({ lines, phase: "ready", quote: null, error: null });
    })
      .then(() => {
        if (identity === identityVersion && quoteRequested) void refreshQuote();
      })
      .catch(() => {
        if (identity === identityVersion) fail(serviceError);
      });
  }

  function setSessionUser(userId: string | null) {
    if (userId === sessionUserId) return;
    const wasUnknown = sessionUserId === undefined;
    sessionUserId = userId;
    if (wasUnknown && !userId && !account) return;

    identityVersion++;
    refresh = null;
    account = Boolean(userId);
    if (account) {
      hydrate();
      publish({ lines: [], quote: null, phase: "loading", error: null });
      syncPendingGuestCart();
      loadAccount();
    } else {
      const storage = readStorage();
      syncGuest(storage.serialized);
      if (quoteRequested) void refreshQuote();
    }
  }

  function mergeForUser(
    userId: string,
  ): Promise<CartMergeResult | { status: "empty" }> {
    setSessionUser(userId);
    const identity = identityVersion;
    return enqueueWork(async () => {
      const storage = readStorage();
      if (!storage.available)
        return { status: "retry", message: storageError } as const;
      const snapshot = storage.serialized;
      if (!snapshot || !parseGuestCart(snapshot)?.lines.length)
        return { status: "empty" } as const;
      if (identity !== identityVersion)
        return { status: "retry", message: changedSession.message } as const;

      const result = await mergeGuestCart(snapshot, userId);
      if (result.status !== "merged") return result;

      const current = readStorage();
      if (current.available && current.serialized === snapshot) {
        window.localStorage.removeItem(guestCartKey);
      }
      if (identity !== identityVersion)
        return { status: "retry", message: changedSession.message } as const;

      publish({
        lines: result.lines,
        quote: null,
        phase: "ready",
        error: null,
      });
      syncPendingGuestCart();
      const quote = await quoteCart(result.lines).catch(() => null);
      if (
        identity === identityVersion &&
        quote?.selection?.source === "account"
      ) {
        applyAccountResult(quote, true);
      }
      if (
        current.available &&
        current.serialized !== snapshot &&
        parseGuestCart(current.serialized)?.lines.length
      ) {
        return {
          status: "conflict",
          message:
            "Your guest cart changed while it was being added. Review your account cart before adding these items again.",
        } as const;
      }
      return result;
    }).catch(() => ({ status: "retry", message: serviceError }) as const);
  }

  function modifyPendingGuest(change: CartChange | "discard") {
    return enqueueWork(() => {
      const current = readStorage();
      if (!current.available) throw new Error(storageError);
      const guest = parseGuestCart(current.serialized);
      if (!guest) return;
      const result =
        change === "discard"
          ? { lines: [] }
          : buildCartSelection(guest.lines, change);
      if ("error" in result) throw new Error(result.error);
      if (result.lines.length) {
        window.localStorage.setItem(
          guestCartKey,
          JSON.stringify({ ...guest, lines: result.lines }),
        );
      } else {
        window.localStorage.removeItem(guestCartKey);
      }
      syncPendingGuestCart();
    });
  }

  function refreshQuote() {
    quoteRequested = true;
    if (refresh) return refresh;

    const request = enqueue(quoteCart);
    refresh = request;
    void request.then(() => {
      if (refresh === request) refresh = null;
    });
    return request;
  }

  function onStorage(event: StorageEvent) {
    if (event.key !== guestCartKey && event.key !== null) return;
    if (account) {
      const previous = state.pendingGuestLines;
      syncPendingGuestCart();
      if (previous.length && !state.pendingGuestLines.length && sessionUserId)
        loadAccount();
      return;
    }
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
    setSessionUser,
    mergeForUser,
    modifyPendingGuest,
    addToCart: (line: CartIntent) =>
      enqueue((lines) => addToCart(lines, line, sessionUserId)),
    updateLine: (line: UpdateCartLine) =>
      enqueue((lines) => updateLine(lines, line, sessionUserId)),
    removeLine: (offerId: string) =>
      enqueue((lines) => removeLine(lines, offerId, sessionUserId)),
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
    setSessionUser: store.setSessionUser,
    mergeForUser: store.mergeForUser,
    modifyPendingGuest: store.modifyPendingGuest,
    addToCart: store.addToCart,
    updateLine: store.updateLine,
    removeLine: store.removeLine,
  };
}
