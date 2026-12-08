import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn } from "storybook/test";
import { Button } from "./button";
import { Filters } from "./filters";
import { Input } from "./input";
import { Select } from "./select";

const meta = {
  title: "Marketplace/Filters",
  component: Filters,
  decorators: [
    (Story) => (
      <div className="max-w-sm">
        <Story />
      </div>
    ),
  ],
  args: {
    groups: [
      {
        id: "platform",
        label: "Platform",
        options: [
          { value: "steam", label: "Steam", count: 42 },
          { value: "xbox", label: "Xbox" },
          { value: "switch", label: "Nintendo Switch", disabled: true },
        ],
      },
      {
        id: "region",
        label: "Region",
        options: [
          { value: "global", label: "Global" },
          { value: "eu", label: "Europe" },
        ],
      },
    ],
    selected: {},
    onSelectionChange: fn(),
  },
} satisfies Meta<typeof Filters>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Selection: Story = {
  play: async ({ args, canvas, userEvent }) => {
    const steam = canvas.getByRole("checkbox", { name: "Steam" });
    await expect(steam).toHaveAccessibleDescription("42 matches");
    await userEvent.click(steam);
    await expect(args.onSelectionChange).toHaveBeenCalledWith(
      "platform",
      "steam",
      true,
    );
  },
};

export const SelectedWithControls: Story = {
  args: {
    selected: { platform: ["steam"], region: ["global"] },
    sort: (
      <Select
        label="Sort by"
        defaultValue="popular"
        options={[
          { value: "popular", label: "Most popular" },
          { value: "price", label: "Lowest price" },
        ]}
      />
    ),
    priceRange: <Input label="Maximum price" type="number" min={0} />,
    actions: <Button variant="secondary">Clear filters</Button>,
  },
};

export const CollapsedPrice: Story = {
  args: {
    heading: "Filters",
    groups: [
      ...meta.args.groups,
      {
        id: "price",
        label: "Price",
        content: <Input label="Maximum price" type="number" min={0} />,
        defaultOpen: false,
      },
    ],
  },
  play: async ({ canvas, userEvent }) => {
    const price = canvas.getByRole("button", { name: "Price" });
    await expect(price).toHaveAttribute("aria-expanded", "false");
    price.focus();
    await userEvent.keyboard("{Enter}");
    await expect(
      canvas.getByRole("spinbutton", { name: "Maximum price" }),
    ).toBeVisible();
  },
};
