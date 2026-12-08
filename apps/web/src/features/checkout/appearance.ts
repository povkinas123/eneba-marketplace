import type { Appearance } from "@stripe/stripe-js";
import { themeTokens, type ThemeMode } from "@repo/components/theme-tokens";

export function checkoutAppearance(mode: ThemeMode): Appearance {
  const colors = themeTokens.colors[mode];
  return {
    theme: mode === "dark" ? "night" : "stripe",
    variables: {
      colorPrimary: colors.primary,
      colorBackground: colors.surface,
      colorText: colors.foreground,
      colorDanger: colors.danger,
      colorTextSecondary: colors.muted,
      fontFamily: themeTokens.typography.sans,
      fontSizeBase: themeTokens.typography.scale.body.size,
      spacingUnit: themeTokens.spacing.unit,
      borderRadius: themeTokens.radii.control,
    },
    rules: {
      ".Input": { borderColor: colors.control },
      ".Input:focus": { boxShadow: `0 0 0 2px ${colors.focus}` },
    },
  };
}
