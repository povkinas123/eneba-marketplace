import { themeTokens } from "@repo/components/theme-tokens";
import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

const merge = extendTailwindMerge({
  extend: {
    theme: {
      text: Object.keys(themeTokens.typography.scale),
      radius: Object.keys(themeTokens.radii),
      shadow: Object.keys(themeTokens.shadows),
      spacing: Object.keys(themeTokens.spacing).filter(
        (name) => name !== "unit",
      ),
    },
  },
});

export function cn(...classes: ClassValue[]) {
  return merge(clsx(classes));
}
