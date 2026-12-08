import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { StripePayment } from "./payment-form";
import type { CheckoutReview } from "./types";

const mocks = vi.hoisted(() => ({
  startCheckout: vi.fn(),
  validate: vi.fn(),
  confirm: vi.fn(),
  replace: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: mocks.replace, refresh: vi.fn() }),
}));
vi.mock("@stripe/react-stripe-js", () => ({
  Elements: ({ children }: { children: ReactNode }) => children,
  PaymentElement: ({ onReady }: { onReady: () => void }) => (
    <button type="button" onClick={onReady}>
      Load test card form
    </button>
  ),
  useElements: () => ({ submit: mocks.validate }),
  useStripe: () => ({ confirmPayment: mocks.confirm }),
}));
vi.mock("@stripe/stripe-js/pure", () => ({
  loadStripe: () => Promise.resolve({}),
}));
vi.mock("./actions", () => ({
  startCheckout: mocks.startCheckout,
  cancelCheckout: vi.fn(),
  confirmFakeCheckout: vi.fn(),
}));

const attempt = "2816caa7-b303-491b-99d8-a53f2e387b6e";
const returnUrl = `http://localhost:3000/checkout/complete?attempt=${attempt}`;
const review: CheckoutReview = {
  currency: "EUR",
  lines: [
    {
      offer_id: "a7fd486e-59d1-401b-8de6-eeda921e236c",
      product_name: "Test game",
      quantity: 1,
      seller_name: "Test seller",
      unit_price_cents: 500,
    },
  ],
  provider: "stripe",
  total_cents: 500,
  unavailable: false,
};

function pay() {
  render(<StripePayment review={review} publishableKey="pk_test_example" />);
  fireEvent.click(screen.getByRole("button", { name: "Load test card form" }));
  fireEvent.click(screen.getByRole("button", { name: "Pay €5.00" }));
}

describe("deferred card checkout", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  afterEach(cleanup);

  it("validates the payment form, prepares the attempt and confirms payment in order", async () => {
    mocks.validate.mockResolvedValue({});
    mocks.startCheckout.mockResolvedValue({
      ok: true,
      data: {
        attempt_id: attempt,
        cancellation_requested: false,
        client_secret: "test-secret",
        returnUrl,
        status: "pending",
      },
    });
    mocks.confirm.mockResolvedValue({ paymentIntent: { status: "succeeded" } });

    pay();

    await waitFor(() => {
      expect(mocks.replace).toHaveBeenCalledWith(
        `/checkout/complete?attempt=${attempt}`,
      );
    });
    expect(mocks.validate).toHaveBeenCalledBefore(mocks.startCheckout);
    expect(mocks.startCheckout).toHaveBeenCalledBefore(mocks.confirm);
    expect(mocks.confirm).toHaveBeenCalledWith({
      elements: { submit: mocks.validate },
      clientSecret: "test-secret",
      confirmParams: { return_url: returnUrl },
      redirect: "if_required",
    });
  });

  it("does not reserve stock when Elements validation fails", async () => {
    mocks.validate.mockResolvedValue({
      error: { message: "Check your card details." },
    });

    pay();

    expect((await screen.findByRole("alert")).textContent).toBe(
      "Check your card details.",
    );
    expect(mocks.startCheckout).not.toHaveBeenCalled();
    expect(mocks.confirm).not.toHaveBeenCalled();
  });
});
