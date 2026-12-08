import assert from "node:assert/strict";
import { test } from "node:test";
import { cn } from "../src/cn.ts";

test("merges named type sizes separately from text colors", () => {
  assert.equal(
    cn("text-body text-muted", "text-caption text-foreground"),
    "text-caption text-foreground",
  );
});

test("accepts conditional classes and lets consumers override defaults", () => {
  assert.equal(
    cn("px-3 py-2", false, { "font-semibold": true }, "px-4"),
    "py-2 font-semibold px-4",
  );
});
