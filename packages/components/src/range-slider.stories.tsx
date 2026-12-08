import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect, fn } from "storybook/test";
import { RangeSlider } from "./range-slider";

const meta = {
  title: "Controls/Range slider",
  component: RangeSlider,
  args: {
    min: 0,
    max: 100,
    value: [20, 80],
    minLabel: "Minimum price",
    maxLabel: "Maximum price",
    formatValue: (value) => `€${String(value)}`,
    onValueChange: fn(),
    onValueCommitted: fn(),
  },
  decorators: [
    (Story) => (
      <div className="w-full max-w-sm">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof RangeSlider>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Keyboard: Story = {
  render: function Controlled(args) {
    const [range, setRange] = useState(args.value);
    return (
      <RangeSlider
        {...args}
        value={range}
        onValueChange={(next) => {
          args.onValueChange(next);
          setRange(next);
        }}
      />
    );
  },
  play: async ({ args, canvas, userEvent }) => {
    const minimum = canvas.getByRole("slider", { name: "Minimum price" });
    minimum.focus();
    await userEvent.keyboard("{ArrowRight}");
    await expect(minimum).toHaveAttribute("aria-valuetext", "€21");
    await expect(args.onValueCommitted).toHaveBeenLastCalledWith([21, 80]);
  },
};

export const Disabled: Story = {
  args: { disabled: true },
};
