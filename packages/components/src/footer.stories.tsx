import type { Meta, StoryObj } from "@storybook/react-vite";
import { Footer } from "./footer";

const meta = {
  title: "Marketplace/Footer",
  component: Footer,
  parameters: { layout: "fullscreen" },
  args: {
    brand: { label: "Game Market", href: "/" },
    groups: [
      {
        label: "Browse",
        links: [
          { label: "Games", href: "#games" },
          { label: "Gift cards", href: "#gift-cards" },
        ],
      },
      {
        label: "Support",
        links: [
          { label: "Help center", href: "#help" },
          { label: "Contact", href: "#contact" },
        ],
      },
    ],
    legal: <a href="#privacy">Privacy policy</a>,
  },
} satisfies Meta<typeof Footer>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Navigation: Story = {};

export const CatalogPreview: Story = {
  args: { groups: meta.args.groups.slice(0, 1) },
};
