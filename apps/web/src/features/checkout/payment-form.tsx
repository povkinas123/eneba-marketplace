"use client";

import { Button } from "@repo/components/button";
import { Price } from "@repo/components/price";
import {
  Elements,
  PaymentElement,
  useElements,
  useStripe,
} from "@stripe/react-stripe-js";
import { loadStripe } from "@stripe/stripe-js/pure";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useEffect,
  useRef,
  useState,
  useTransition,
  type SubmitEvent,
} from "react";
import { authPath } from "@/lib/auth/return-to";
import { checkoutCompletePath } from "@/lib/checkout-paths";
import { useHydrated } from "@/lib/use-hydrated";
import { cancelCheckout, confirmFakeCheckout, startCheckout } from "./actions";
import { checkoutAppearance } from "./appearance";
import { formatCheckoutPrice } from "./format-price";
import type { CheckoutReview, CheckoutStarted, FakeOutcome } from "./types";

type StartedCheckout = CheckoutStarted & { returnUrl: string };

type PaymentResult = { kind: "complete" } | { kind: "retry"; message: string };

const declineMessage = "Payment declined. Try a different card.";
const paymentUnavailable = "Payment is temporarily unavailable. Try again.";

const paymentErrors = {
  "signed-out": "Sign in again to continue.",
  "not-found": "This checkout is no longer available.",
  changed: "Your checkout changed. Review the current total and try again.",
  unavailable: paymentUnavailable,
} as const;

function PaymentForm({
  review,
  disabled = false,
  prepare,
  confirm,
  onReviewChanged,
  children,
}: {
  review: CheckoutReview;
  disabled?: boolean;
  prepare?: () => Promise<string | null>;
  confirm: (
    checkout: StartedCheckout,
    fakeOutcome: FakeOutcome,
  ) => Promise<PaymentResult>;
  onReviewChanged?: (changed: boolean) => void;
  children?: React.ReactNode;
}) {
  const router = useRouter();
  const hydrated = useHydrated();
  const [refreshing, refresh] = useTransition();
  const [busy, setBusy] = useState(false);
  const [attemptId, setAttemptId] = useState(review.attempt?.attempt_id);
  const [error, setError] = useState(
    review.attempt?.declined ? declineMessage : "",
  );
  const workInProgress = useRef(false);
  const idempotencyKey = useRef<string | null>(null);
  const fake = review.provider === "fake";
  const total = formatCheckoutPrice(review.total_cents);

  function refreshReview() {
    refresh(() => {
      router.refresh();
    });
  }

  async function pay(fakeOutcome: FakeOutcome = "succeeded") {
    if (workInProgress.current || disabled || refreshing) return;
    workInProgress.current = true;
    setBusy(true);
    setError("");
    onReviewChanged?.(false);
    let leaving = false;
    try {
      const validation = await prepare?.();
      if (validation) {
        setError(validation);
        return;
      }

      const requestId =
        review.attempt?.attempt_id ??
        (idempotencyKey.current ??= crypto.randomUUID());
      const result = await startCheckout({
        idempotency_key: requestId,
        lines: review.lines.map(({ offer_id, quantity, unit_price_cents }) => ({
          offer_id,
          quantity,
          unit_price_cents,
        })),
      });

      if (!result.ok) {
        if (result.problem === "signed-out") {
          leaving = true;
          router.replace(authPath("/sign-in", "/checkout"));
          return;
        }
        if (result.problem === "changed" && onReviewChanged) {
          onReviewChanged(true);
        } else {
          setError(paymentErrors[result.problem]);
        }
        if (result.problem === "changed" || result.problem === "not-found")
          refreshReview();
        return;
      }

      const checkout = result.data;
      setAttemptId(checkout.attempt_id);
      const completionPath = checkoutCompletePath(checkout.attempt_id);
      if (checkout.status !== "pending" || checkout.cancellation_requested) {
        leaving = true;
        router.replace(completionPath);
        return;
      }

      const outcome = await confirm(checkout, fakeOutcome);
      if (outcome.kind === "complete") {
        leaving = true;
        router.replace(completionPath);
      } else {
        setError(outcome.message);
      }
    } catch {
      setError(paymentUnavailable);
    } finally {
      if (!leaving) {
        workInProgress.current = false;
        setBusy(false);
      }
    }
  }

  async function cancel() {
    if (!attemptId || workInProgress.current) return;
    workInProgress.current = true;
    setBusy(true);
    setError("");
    const complete = checkoutCompletePath(attemptId);
    try {
      const result = await cancelCheckout(attemptId);
      router.replace(
        !result.ok && result.problem === "signed-out"
          ? authPath("/sign-in", complete)
          : complete,
      );
    } catch {
      router.replace(complete);
    }
  }

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    void pay();
  }

  return (
    <form
      method="post"
      className="grid gap-4"
      onSubmit={submit}
      aria-busy={busy || refreshing}
    >
      {children}
      {error && (
        <p role="alert" className="text-danger">
          {error}
        </p>
      )}
      <fieldset
        disabled={!hydrated || disabled || busy || refreshing}
        className="grid gap-3"
      >
        <div
          data-checkout-pay-bar
          className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3 border-t border-control bg-surface px-gutter pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] lg:static lg:block lg:border-none lg:p-0"
        >
          <div className="grid lg:hidden" aria-hidden="true">
            <span className="text-caption text-muted">Total</span>
            <Price amount={total} size="compact" />
          </div>
          <Button type="submit" size="lg" className="w-full px-3 py-2">
            Pay {total}
            {fake && " (test)"}
          </Button>
        </div>
        {!fake && (
          <p className="text-center text-caption text-muted">
            Payments are processed by Stripe.
          </p>
        )}
        {fake && (
          <Button
            type="button"
            className="justify-self-start"
            variant="secondary"
            onClick={() => void pay("declined")}
          >
            Simulate a decline
          </Button>
        )}
        {attemptId && (
          <Button
            type="button"
            className="justify-self-start"
            variant="ghost"
            onClick={() => void cancel()}
          >
            Cancel checkout
          </Button>
        )}
      </fieldset>
      {busy && <p role="status">Processing payment…</p>}
      {attemptId && !busy && (
        <Link
          href={checkoutCompletePath(attemptId)}
          className="w-fit rounded-control font-semibold underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-focus"
        >
          Check payment status
        </Link>
      )}
    </form>
  );
}

function CardPaymentForm({
  review,
  onReviewChanged,
}: {
  review: CheckoutReview;
  onReviewChanged?: (changed: boolean) => void;
}) {
  const stripe = useStripe();
  const elements = useElements();
  const [ready, setReady] = useState(false);
  const [formError, setFormError] = useState(false);

  return (
    <PaymentForm
      review={review}
      onReviewChanged={onReviewChanged}
      disabled={!stripe || !elements || !ready || formError}
      prepare={async () => {
        if (!elements) return paymentUnavailable;
        const { error } = await elements.submit();
        return error?.message ?? (error ? "Check your card details." : null);
      }}
      confirm={async (checkout) => {
        if (!stripe || !elements)
          return { kind: "retry", message: paymentUnavailable };
        if (!checkout.client_secret) return { kind: "complete" };
        const { error } = await stripe.confirmPayment({
          elements,
          clientSecret: checkout.client_secret,
          confirmParams: { return_url: checkout.returnUrl },
          redirect: "if_required",
        });
        if (error?.type === "card_error")
          return { kind: "retry", message: declineMessage };
        if (error?.type === "validation_error") {
          return {
            kind: "retry",
            message: error.message ?? "Check your card details.",
          };
        }
        return { kind: "complete" };
      }}
    >
      <PaymentElement
        onReady={() => {
          setReady(true);
        }}
        onLoadError={() => {
          setFormError(true);
        }}
      />
      {formError && (
        <p role="alert" className="text-danger">
          The payment form couldn’t load. Reload the page to try again.
        </p>
      )}
    </PaymentForm>
  );
}

export function StripePayment({
  review,
  publishableKey,
  onReviewChanged,
}: {
  review: CheckoutReview;
  publishableKey: string;
  onReviewChanged?: (changed: boolean) => void;
}) {
  const [stripe] = useState(() => loadStripe(publishableKey).catch(() => null));
  const [unavailable, setUnavailable] = useState(false);

  useEffect(() => {
    let mounted = true;
    void stripe.then((sdk) => {
      if (mounted && !sdk) setUnavailable(true);
    });
    return () => {
      mounted = false;
    };
  }, [stripe]);

  if (unavailable) {
    return (
      <p role="alert" className="text-danger">
        The payment service couldn’t load. Reload the page to try again.
      </p>
    );
  }
  return (
    <Elements
      stripe={stripe}
      options={{
        mode: "payment",
        amount: review.total_cents,
        currency: "eur",
        allowedPaymentMethodTypes: ["card"],
        appearance: checkoutAppearance("dark"),
      }}
    >
      <CardPaymentForm review={review} onReviewChanged={onReviewChanged} />
    </Elements>
  );
}

export function FakePayment({
  review,
  onReviewChanged,
}: {
  review: CheckoutReview;
  onReviewChanged?: (changed: boolean) => void;
}) {
  return (
    <PaymentForm
      review={review}
      onReviewChanged={onReviewChanged}
      confirm={async (checkout, outcome) => {
        const result = await confirmFakeCheckout(checkout.attempt_id, outcome);
        if (!result.ok) {
          return { kind: "retry", message: paymentErrors[result.problem] };
        }
        if (result.data.status === "pending" && result.data.declined) {
          return { kind: "retry", message: declineMessage };
        }
        return { kind: "complete" };
      }}
    />
  );
}
