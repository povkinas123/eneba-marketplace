import type { Meta, StoryObj } from "@storybook/react-vite";
import { Badge } from "./badge";
import { Button } from "./button";
import { ProductCard } from "./product-card";

const meta = {
  title: "Marketplace/ProductCard",
  component: ProductCard,
  decorators: [
    (Story) => (
      <div className="max-w-xs">
        <Story />
      </div>
    ),
  ],
  args: { title: "Orbit Odyssey", region: "Global", platform: "Steam" },
} satisfies Meta<typeof ProductCard>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Available: Story = {
  args: {
    href: "#orbit-odyssey",
    badge: <Badge tone="discount">20% off</Badge>,
    price: { amount: "€19.99", previousAmount: "€24.99", prefix: "From" },
    actions: <Button size="sm">View offers</Button>,
  },
};

export const SoldOut: Story = {
  args: { variant: "sold-out" },
};

export const Compact: Story = {
  args: {
    layout: "compact",
    title: "Orbit Odyssey Gift Card · €20",
    platform: "Gift Card",
    href: "#gift-card",
    badge: <Badge tone="accent">Gift card</Badge>,
    price: { amount: "€20.00", prefix: "From" },
  },
};
