import "@testing-library/jest-dom/vitest";
import { render, screen, within } from "@testing-library/react";
import { expect, test } from "vitest";
import { BlockContent } from "./block-content";

test("isolates provider failure and omits a block disabled after layout retrieval", () => {
  render(
    <>
      <BlockContent
        block={{ id: "deals", type: "deals", title: "Deals" }}
        result={{ status: "unavailable" }}
      >
        {() => <p>Deal products</p>}
      </BlockContent>
      <BlockContent
        block={{
          id: "categories",
          type: "category_tiles",
          title: "Categories",
        }}
        result={{ status: "missing" }}
      >
        {() => <p>Category tiles</p>}
      </BlockContent>
      <BlockContent
        block={{ id: "featured", type: "hero_banner", title: "Featured" }}
        result={{ status: "ready", data: "Featured campaign" }}
      >
        {(title) => <p>{title}</p>}
      </BlockContent>
    </>,
  );

  const deals = screen.getByRole("region", { name: "Deals" });
  expect(
    within(deals).getByText("This section is temporarily unavailable."),
  ).toBeInTheDocument();
  expect(screen.queryByRole("region", { name: "Categories" })).toBeNull();
  const featured = screen.getByRole("region", { name: "Featured" });
  expect(within(featured).getByText("Featured campaign")).toBeInTheDocument();
});
