import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect } from "storybook/test";
import { ProductGallery } from "./product-gallery";

const imageUrl =
  "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";

const meta = {
  title: "Marketplace/ProductGallery",
  component: ProductGallery,
  args: {
    label: "Product gallery",
    images: [
      { url: imageUrl, alt: "Workshop cover" },
      { url: imageUrl, alt: "Workshop interior" },
    ],
  },
  decorators: [
    (Story) => (
      <main className="max-w-sm">
        <Story />
      </main>
    ),
  ],
} satisfies Meta<typeof ProductGallery>;

export default meta;
type Story = StoryObj<typeof meta>;

export const SelectImage: Story = {
  play: async ({ canvas, userEvent }) => {
    const cover = canvas.getByRole("button", { name: "View Workshop cover" });
    const interior = canvas.getByRole("button", {
      name: "View Workshop interior",
    });

    await expect(cover).toHaveAttribute("aria-pressed", "true");
    await userEvent.tab();
    await userEvent.tab();
    await expect(interior).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    await expect(interior).toHaveAttribute("aria-pressed", "true");
    await expect(
      canvas.getByRole("img", { name: "Workshop interior" }),
    ).toBeVisible();
  },
};

export const NoArtwork: Story = {
  args: { images: [] },
};
