import type { Meta, StoryObj } from "@storybook/react-vite";
import { Badge } from "./badge";
import { Button } from "./button";
import { OfferRow } from "./offer-row";

const meta = {
  title: "Marketplace/OfferRow",
  component: OfferRow,
  decorators: [
    (Story) => (
      <div className="max-w-3xl">
        <Story />
      </div>
    ),
  ],
  args: {
    seller: "Orbital Keys",
    detail: "Digital delivery",
    ratingLabel: "4.9 out of 5",
    price: { amount: "€19.99" },
  },
} satisfies Meta<typeof OfferRow>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Standard: Story = {
  args: { action: <Button variant="secondary">Choose offer</Button> },
};

export const Featured: Story = {
  args: {
    variant: "featured",
    badge: <Badge tone="accent">Featured offer</Badge>,
    action: <Button>Choose offer</Button>,
  },
};
