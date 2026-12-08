import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect, fn, waitFor, within } from "storybook/test";
import { Button } from "./button";
import { Combobox } from "./combobox";

const meta = {
  title: "Controls/Combobox",
  component: Combobox,
  args: {
    label: "Search products",
    inputName: "q",
    query: "eldn",
    options: [
      { value: "elden-ring", label: "Elden Ring", description: "Steam" },
      { value: "elden-ring-edition", label: "Elden Ring Deluxe Edition" },
    ],
    open: true,
    onQueryChange: fn(),
    onOpenChange: fn(),
    onOptionSelect: fn(),
  },
  decorators: [
    (Story) => (
      <main className="grid min-h-64 max-w-sm content-start gap-4">
        <nav aria-label="Primary">
          <a href="#catalog">Catalog</a>
        </nav>
        <Story />
        <a href="#help">Help</a>
      </main>
    ),
  ],
} satisfies Meta<typeof Combobox>;

export default meta;
type Story = StoryObj<typeof meta>;

export const SelectFuzzyOption: Story = {
  play: async ({ args, canvas, canvasElement, userEvent }) => {
    const body = within(canvasElement.ownerDocument.body);
    const first = await body.findByRole("option", { name: "Elden Ring Steam" });
    const input = canvas.getByRole("combobox", { name: "Search products" });
    await expect(canvas.getByRole("link", { name: "Catalog" })).toBeVisible();
    await expect(canvas.getByRole("link", { name: "Help" })).toBeVisible();
    input.focus();
    await userEvent.keyboard("{ArrowDown}");
    await expect(input).toHaveAttribute("aria-activedescendant", first.id);
    await userEvent.keyboard("{Enter}");
    await expect(args.onOptionSelect).toHaveBeenCalledWith(
      expect.objectContaining({ value: "elden-ring" }),
    );
  },
};

export const TextEntry: Story = {
  args: { open: false, query: "" },
  render: function SearchForm(args) {
    const [query, setQuery] = useState(args.query);
    const [open, setOpen] = useState(args.open);
    const [submitted, setSubmitted] = useState("");

    return (
      <>
        <form
          className="flex items-start gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            const value = new FormData(event.currentTarget).get("q");
            setSubmitted(typeof value === "string" ? value : "");
          }}
        >
          <Combobox
            {...args}
            query={query}
            open={open}
            onQueryChange={(value) => {
              setQuery(value);
              setOpen(Boolean(value));
            }}
            onOpenChange={setOpen}
          />
          <Button type="submit">Search</Button>
        </form>
        {submitted && <p>Submitted {submitted}</p>}
      </>
    );
  },
  play: async ({ args, canvas, canvasElement, userEvent }) => {
    const input = canvas.getByRole("combobox", { name: "Search products" });
    await userEvent.type(input, "eldn");
    const body = within(canvasElement.ownerDocument.body);
    await body.findByRole("option", { name: "Elden Ring Steam" });
    await userEvent.keyboard("{Escape}");
    await waitFor(async () => {
      await expect(input).toHaveAttribute("aria-expanded", "false");
    });
    await expect(input).toHaveValue("eldn");
    await expect(input).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    await expect(canvas.getByText("Submitted eldn")).toBeVisible();
    await expect(args.onOptionSelect).not.toHaveBeenCalled();
  },
};

export const Loading: Story = {
  args: { options: [], status: "Loading suggestions…" },
};
