import type { Meta, StoryObj } from "@storybook/react-vite";
import { Input } from "./input";
import { Header } from "./header";
import { IconButton } from "./icon-button";

const meta = {
  title: "Marketplace/Header",
  component: Header,
  parameters: { layout: "fullscreen" },
  args: {
    brand: { label: "Game Market", compactLabel: "Market", href: "/" },
    links: [
      { label: "Store", href: "#store", current: true },
      { label: "Gift cards", href: "#gift-cards" },
    ],
    search: <Input type="search" label="Search games" />,
    actions: (
      <IconButton icon={<span aria-hidden="true">♡</span>} label="Wishlist" />
    ),
  },
} satisfies Meta<typeof Header>;

export default meta;
type Story = StoryObj<typeof meta>;

export const WithNavigation: Story = {};

export const Homepage: Story = {
  args: {
    search: undefined,
    links: [
      { label: "Store", href: "#store" },
      { label: "Gift cards", href: "#gift-cards" },
    ],
  },
};

export const BrandOnly: Story = {
  args: { links: undefined, search: undefined, actions: undefined },
};
