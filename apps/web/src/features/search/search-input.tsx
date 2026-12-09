"use client";

import { Button } from "@repo/components/button";
import { Combobox, type ComboboxOption } from "@repo/components/combobox";
import { IconButton } from "@repo/components/icon-button";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { productPath } from "@/lib/product-path";
import { SearchMatch } from "./highlight-search-match";
import { maxSearchQueryLength } from "./search-input-query";
import { useSearchSuggest } from "./use-search-suggest";

export function SearchInput({ prominent = false }: { prominent?: boolean }) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const suggest = useSearchSuggest();
  const options = suggest.status === "ready" ? suggest.options : [];
  const label = prominent ? "Search games and gift cards" : "Search products";

  function close() {
    setOpen(false);
    suggest.cancel();
  }

  function selectOption(option: ComboboxOption) {
    close();
    setQuery("");
    router.push(productPath(option.value));
  }

  let status: string | undefined;
  if (suggest.status === "loading") status = "Loading suggestions…";
  if (suggest.status === "unavailable") status = "Suggestions unavailable.";
  if (suggest.status === "ready") {
    status =
      options.length === 0
        ? "No suggestions."
        : `${String(options.length)} ${options.length === 1 ? "suggestion" : "suggestions"}.`;
  }

  return (
    <form
      action="/search"
      role="search"
      className={
        prominent
          ? "flex min-w-0 flex-1 items-start gap-2 [&_input]:min-h-12"
          : "relative flex [&_input]:min-h-11 [&_input]:bg-background [&_input]:pr-12"
      }
      onSubmit={close}
    >
      <Combobox
        label={label}
        inputName="q"
        placeholder={label}
        maxLength={maxSearchQueryLength}
        query={query}
        options={options.map((option) => ({
          value: option.slug,
          label: option.name,
          displayLabel: <SearchMatch title={option.name} query={query} />,
          description: `${option.platform} · ${option.region}`,
        }))}
        open={open}
        status={status}
        onQueryChange={(value) => {
          setQuery(value);
          setOpen(suggest.request(value));
        }}
        onOpenChange={(value) => {
          if (!value) close();
          else if (!open) setOpen(suggest.request(query));
        }}
        onOptionSelect={selectOption}
      />
      {prominent ? (
        <Button type="submit" size="lg" variant="secondary">
          Search
        </Button>
      ) : (
        <IconButton
          type="submit"
          label="Search"
          className="absolute inset-y-0 right-0 size-11 rounded-l-none"
          icon={
            <span className="relative -translate-x-px -translate-y-px size-3.5 rounded-full border-[1.5px] border-current after:absolute after:right-[-5px] after:bottom-[-2px] after:h-px after:w-1.5 after:rotate-45 after:bg-current" />
          }
        />
      )}
    </form>
  );
}
