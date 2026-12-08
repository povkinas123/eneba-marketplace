import assert from "node:assert/strict";
import { test } from "node:test";
import { themeTokens } from "../src/theme-tokens.ts";

type Color = keyof typeof themeTokens.colors.dark;

function linearChannel(hex: string, start: number) {
  const value = Number.parseInt(hex.slice(start, start + 2), 16) / 255;
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}

function luminance(hex: string) {
  return (
    0.2126 * linearChannel(hex, 1) +
    0.7152 * linearChannel(hex, 3) +
    0.0722 * linearChannel(hex, 5)
  );
}

function contrast(first: string, second: string) {
  const a = luminance(first);
  const b = luminance(second);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

const surfaces = ["background", "surface", "surface-raised"] as const;
const textPairs: ReadonlyArray<readonly [Color, Color]> = [
  ...surfaces.map((surface) => ["foreground", surface] as const),
  ...surfaces.map((surface) => ["muted", surface] as const),
  ...surfaces.map((surface) => ["danger", surface] as const),
  ["primary-foreground", "primary"],
  ["primary-foreground", "primary-hover"],
  ["primary-foreground", "primary-active"],
  ["accent-foreground", "accent"],
  ["success-foreground", "success"],
  ["discount-foreground", "discount"],
];

for (const [mode, colors] of Object.entries(themeTokens.colors)) {
  test(`${mode} text colors meet 4.5:1 contrast`, () => {
    for (const [foreground, background] of textPairs) {
      const ratio = contrast(colors[foreground], colors[background]);
      assert.ok(
        ratio >= 4.5,
        `${foreground} on ${background}: ${ratio.toFixed(2)}:1`,
      );
    }
  });

  test(`${mode} focus and control boundaries meet 3:1 contrast`, () => {
    for (const indicator of ["focus", "control"] as const) {
      for (const surface of surfaces) {
        const ratio = contrast(colors[indicator], colors[surface]);
        assert.ok(
          ratio >= 3,
          `${indicator} against ${surface}: ${ratio.toFixed(2)}:1`,
        );
      }
    }
  });
}
