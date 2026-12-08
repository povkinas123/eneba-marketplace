import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect } from "storybook/test";
import { Input } from "./input";

const meta = {
  title: "Primitives/Input",
  component: Input,
  args: { label: "Search games" },
} satisfies Meta<typeof Input>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Search: Story = {
  args: { type: "search", placeholder: "Game title" },
  play: async ({ canvas, userEvent }) => {
    const search = canvas.getByRole("searchbox", { name: "Search games" });
    await userEvent.type(search, "Orbit");
    await expect(search).toHaveValue("Orbit");
  },
};

export const PriceLimit: Story = {
  args: { label: "Maximum price", type: "number", size: "sm", min: 0 },
};

export const Invalid: Story = {
  args: {
    description: "Use the full title for a narrower search.",
    error: "Enter a game title.",
  },
  play: async ({ canvas }) => {
    const input = canvas.getByRole("textbox", { name: "Search games" });
    await expect(input).toHaveAttribute("aria-invalid", "true");
    await expect(input).toHaveAccessibleDescription(/Enter a game title/);
  },
};
