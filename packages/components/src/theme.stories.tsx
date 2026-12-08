import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect } from "storybook/test";
import { themeTokens } from "./theme-tokens";

const meta = {
  title: "Foundations/Theme",
  render: () => (
    <div className="bg-background text-foreground" data-testid="theme-surface">
      Marketplace theme
    </div>
  ),
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const Theme: Story = {
  play: async ({ canvas, globals }) => {
    const theme: unknown = globals.theme;
    const target = theme === "dark" ? "dark" : "light";
    const root = document.documentElement;
    const rootStyles = getComputedStyle(root);
    const surface = canvas.getByTestId("theme-surface");
    const surfaceStyles = getComputedStyle(surface);
    const bodyStyles = getComputedStyle(document.body);

    await expect(root).toHaveAttribute("data-theme", target);
    await expect(rootStyles.getPropertyValue("--background").trim()).toBe(
      themeTokens.colors[target].background,
    );
    await expect(rootStyles.getPropertyValue("--foreground").trim()).toBe(
      themeTokens.colors[target].foreground,
    );
    await expect(surfaceStyles.backgroundColor).toBe(
      bodyStyles.backgroundColor,
    );
    await expect(surfaceStyles.color).toBe(bodyStyles.color);
  },
};
