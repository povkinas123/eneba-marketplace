import type { Meta, StoryObj } from "@storybook/react-vite";
import { Price } from "./price";

const meta = {
  title: "Primitives/Price",
  component: Price,
  args: { amount: "€19.99" },
} satisfies Meta<typeof Price>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Discounted: Story = {
  args: { previousAmount: "€24.99", prefix: "From", size: "compact" },
};
