import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";
import { Button } from "./button";
import { Drawer } from "./drawer";

const meta = {
  title: "Controls/Drawer",
  component: Drawer,
  args: {
    title: "Filters",
    trigger: <Button>Open filters</Button>,
    children: <p>Choose criteria to narrow your results.</p>,
  },
} satisfies Meta<typeof Drawer>;

export default meta;
type Story = StoryObj<typeof meta>;

export const KeyboardDismissal: Story = {
  play: async ({ canvas, canvasElement, userEvent }) => {
    const trigger = canvas.getByRole("button", { name: "Open filters" });
    trigger.focus();
    await userEvent.keyboard("{Enter}");
    const body = within(canvasElement.ownerDocument.body);
    const dialog = await body.findByRole("dialog", { name: "Filters" });
    await expect(dialog).toBeVisible();
    await userEvent.keyboard("{Escape}");
    await waitFor(async () => {
      await expect(body.queryByRole("dialog", { name: "Filters" })).toBeNull();
    });
    await expect(trigger).toHaveFocus();
  },
};

export const Open: Story = {
  args: { open: true },
};

export const Bottom: Story = {
  ...KeyboardDismissal,
  args: { side: "bottom" },
};
