import { expect, test } from "vitest";
import { formatCartPrice } from "./format";

test("formats EUR cents exactly across the quote range", () => {
  expect(formatCartPrice(0)).toBe("€0.00");
  expect(formatCartPrice(599)).toBe("€5.99");
  expect(formatCartPrice(Number.MAX_SAFE_INTEGER)).toBe(
    "€90,071,992,547,409.91",
  );
});
