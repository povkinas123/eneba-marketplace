import { describe, expect, it } from "vitest";
import { safeReturnTo } from "./return-to";

describe("safeReturnTo", () => {
  it("preserves a marketplace path, search, and fragment", () => {
    expect(safeReturnTo("/store?platform=Steam#results")).toBe(
      "/store?platform=Steam#results",
    );
  });

  it.each([
    "https://other.example/path",
    "//other.example/path",
    "/\\other.example/path",
    "/.//other.example/path",
    ["/cart", "/account"],
    undefined,
  ])("uses the account fallback for %j", (candidate) => {
    expect(safeReturnTo(candidate)).toBe("/account");
  });
});
