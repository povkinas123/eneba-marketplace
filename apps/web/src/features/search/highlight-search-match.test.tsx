import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { SearchMatch } from "./highlight-search-match";

afterEach(cleanup);

test.each([
  ["Elden Ring", "eldn", ["Elden"]],
  ["Minecraft Deluxe", "minecraf", ["Minecraft"]],
  ["Mósslight Harbor", "moss harobr", ["Mósslight", "Harbor"]],
  ["EA Sports FC 25", "fifa", []],
])("highlights matching title words in %s for %s", (title, query, words) => {
  const { container } = render(<SearchMatch title={title} query={query} />);
  expect(container.textContent).toBe(title);
  expect(
    Array.from(container.querySelectorAll("mark"), (mark) => mark.textContent),
  ).toEqual(words);
});
