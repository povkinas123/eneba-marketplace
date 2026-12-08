import type { Meta, StoryObj } from "@storybook/react-vite";
import { Badge } from "./badge";

const meta = {
  title: "Primitives/Badge",
  component: Badge,
  args: { children: "Steam" },
} satisfies Meta<typeof Badge>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Tones: Story = {
  render: () => (
    <div className="flex flex-wrap items-center gap-3">
      <Badge tone="neutral">Steam</Badge>
      <Badge tone="accent">Featured</Badge>
      <Badge tone="success">Available</Badge>
      <Badge tone="discount">20% off</Badge>
    </div>
  ),
};
