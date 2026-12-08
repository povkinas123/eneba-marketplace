import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { ProductOffer } from "./catalog-types";
import { OfferList } from "./offer-list";

const offer: ProductOffer = {
  id: "31af8b49-95ca-4fdc-b4b2-e92769133739",
  currency: "EUR",
  price_cents: 899,
  stock: 3,
  seller: {
    name: "Example Games",
    slug: "example-games",
    rating: 4.5,
    sales: 30,
  },
};

afterEach(cleanup);

it("displays seller stock and price when purchase actions are unavailable", () => {
  const { rerender } = render(<OfferList offers={[offer]} />);

  expect(screen.getByText("Example Games")).toBeTruthy();
  expect(screen.getByText(/3 in stock/)).toBeTruthy();
  expect(screen.getByText("€8.99")).toBeTruthy();
  expect(screen.queryByRole("button", { name: /add to cart/i })).toBeNull();

  rerender(<OfferList offers={[offer]} onChooseOffer={vi.fn()} />);
  expect(screen.getByRole("button", { name: /add to cart/i })).toBeTruthy();
});
