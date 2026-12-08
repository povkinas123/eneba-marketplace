import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect } from "storybook/test";
import { Pagination } from "./pagination";

const meta = {
  title: "Navigation/Pagination",
  component: Pagination,
  args: {
    links: [
      { label: "Previous", href: "?page=1" },
      { label: "1", href: "?page=1", ariaLabel: "Page 1" },
      { label: "2", href: "?page=2", ariaLabel: "Page 2", current: true },
      { label: "3", href: "?page=3", ariaLabel: "Page 3" },
      { label: "Next", href: "?page=3" },
    ],
  },
} satisfies Meta<typeof Pagination>;

export default meta;
type Story = StoryObj<typeof meta>;

export const NumberedPages: Story = {
  play: async ({ canvas, userEvent }) => {
    const first = canvas.getByRole("link", { name: "Page 1" });
    first.focus();
    await userEvent.tab();
    const current = canvas.getByRole("link", { name: "Page 2" });
    await expect(current).toHaveFocus();
    await expect(current).toHaveAttribute("aria-current", "page");
    await expect(canvas.getByRole("link", { name: "Next" })).toHaveAttribute(
      "href",
      "?page=3",
    );
  },
};
