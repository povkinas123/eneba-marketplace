"use client";

import { Button } from "@repo/components/button";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { CartLine } from "./cart-line";
import { useCart } from "./cart-provider";
import type { CartChange, CartMergeResult } from "./cart-types";

type Failure = Exclude<CartMergeResult, { status: "merged" }>;

export function CartSignInCompletion({
  userId,
  returnTo,
}: {
  userId: string;
  returnTo: string;
}) {
  const router = useRouter();
  const { mergeForUser, modifyPendingGuest, pendingGuestLines, pending } =
    useCart();
  const [failure, setFailure] = useState<Failure | null>(null);
  const [editError, setEditError] = useState<string | null>(null);

  const handleResult = useCallback(
    (result: CartMergeResult | { status: "empty" }) => {
      if (result.status === "merged" || result.status === "empty") {
        router.replace(returnTo);
      } else {
        setFailure(result);
      }
    },
    [returnTo, router],
  );

  useEffect(() => {
    let cancelled = false;
    void mergeForUser(userId).then((result) => {
      if (!cancelled) handleResult(result);
    });
    return () => {
      cancelled = true;
    };
  }, [handleResult, mergeForUser, userId]);

  async function editGuestCart(change: CartChange | "discard") {
    setEditError(null);
    try {
      await modifyPendingGuest(change);
      if (change === "discard") router.replace(returnTo);
    } catch (error) {
      setEditError(
        error instanceof Error
          ? error.message
          : "Could not update your guest cart.",
      );
    }
  }

  return (
    <main className="mx-auto grid w-full max-w-2xl flex-1 content-start gap-4 px-gutter py-8">
      <h1 className="text-title font-bold">Combine your carts</h1>
      {failure ? (
        <>
          <p role="alert">{failure.message}</p>
          {editError && <p role="alert">{editError}</p>}
          {failure.status === "rejected" && pendingGuestLines.length > 0 && (
            <ul aria-label="Guest cart items" className="grid gap-3">
              {pendingGuestLines.map((intent) => (
                <CartLine
                  key={intent.offerId}
                  intent={intent}
                  priced={failure.guestQuote?.lines.find(
                    (line) => line.offerId === intent.offerId,
                  )}
                  pending={pending}
                  onUpdate={(quantity) => {
                    void editGuestCart({
                      kind: "update",
                      line: { offerId: intent.offerId, quantity },
                    });
                  }}
                  onRemove={() => {
                    void editGuestCart({
                      kind: "remove",
                      offerId: intent.offerId,
                    });
                  }}
                />
              ))}
            </ul>
          )}
          <div className="flex flex-wrap items-center gap-3">
            {failure.status !== "conflict" && (
              <Button
                disabled={pending}
                onClick={() => void mergeForUser(userId).then(handleResult)}
              >
                Retry merge
              </Button>
            )}
            {pendingGuestLines.length > 0 && (
              <Button
                variant="secondary"
                disabled={pending}
                onClick={() => void editGuestCart("discard")}
              >
                Discard guest cart
              </Button>
            )}
            <Link
              href={failure.status === "conflict" ? "/cart" : returnTo}
              className="underline"
            >
              {failure.status === "conflict"
                ? "Review account cart"
                : "Continue"}
            </Link>
          </div>
        </>
      ) : (
        <p role="status">Loading your account cart…</p>
      )}
    </main>
  );
}
