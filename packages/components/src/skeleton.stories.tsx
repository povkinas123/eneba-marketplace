import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect } from "storybook/test";
import { Skeleton } from "./skeleton";

const meta = {
  title: "Feedback/Skeleton",
  component: Skeleton,
  args: { className: "h-28 w-full max-w-xs" },
  decorators: [
    (Story) => (
      <div role="status" aria-label="Loading results">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof Skeleton>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Loading: Story = {
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("status", { name: "Loading results" }),
    ).toBeVisible();
  },
};
