import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";
import { Select } from "./select";

const meta = {
  title: "Primitives/Select",
  component: Select,
  args: {
    label: "Sort by",
    options: [
      { value: "popular", label: "Most popular" },
      { value: "lowest", label: "Lowest price" },
      { value: "newest", label: "Newest", disabled: true },
    ],
    placeholder: "Choose an order",
  },
} satisfies Meta<typeof Select>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Closed: Story = {};

export const Keyboard: Story = {
  args: { defaultValue: "popular" },
  play: async ({ canvas, canvasElement, userEvent }) => {
    const select = canvas.getByRole("combobox", { name: "Sort by" });
    const body = within(canvasElement.ownerDocument.body);

    await userEvent.tab();
    await expect(select).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    const availableOption = await body.findByRole("option", {
      name: "Lowest price",
    });
    await expect(availableOption).toBeVisible();
    await userEvent.keyboard("{Escape}");
    await expect(select).toHaveAttribute("aria-expanded", "false");
    await waitFor(async () => {
      await expect(select).toHaveFocus();
    });
    await userEvent.keyboard("{Enter}");
    const option = await body.findByRole("option", { name: "Lowest price" });
    await expect(option).toBeVisible();
  },
};
