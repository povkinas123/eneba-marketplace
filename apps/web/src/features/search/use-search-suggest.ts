"use client";

import type { components } from "@eneba/api-client";
import { useCallback, useEffect, useRef, useState } from "react";
import { createBrowserApiClient } from "@/lib/api/browser";
import {
  maxSearchQueryLength,
  normalizeSearchInput,
} from "./search-input-query";

type SuggestState =
  | { status: "idle" | "loading" | "unavailable" }
  | { status: "ready"; options: components["schemas"]["SearchSuggestion"][] };

type Request = { timer: number; controller: AbortController };

export function useSearchSuggest() {
  const [state, setState] = useState<SuggestState>({ status: "idle" });
  const active = useRef<Request | null>(null);

  const clearRequest = useCallback(() => {
    if (!active.current) return;
    window.clearTimeout(active.current.timer);
    active.current.controller.abort();
    active.current = null;
  }, []);

  useEffect(() => clearRequest, [clearRequest]);

  function cancel() {
    clearRequest();
    setState({ status: "idle" });
  }

  function request(input: string) {
    clearRequest();
    const q = normalizeSearchInput(input);
    const length = Array.from(q).length;
    if (length < 2 || length > maxSearchQueryLength) {
      setState({ status: "idle" });
      return false;
    }

    setState({ status: "loading" });
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      void (async () => {
        let next: SuggestState = { status: "unavailable" };
        try {
          const { data } = await createBrowserApiClient().GET(
            "/v1/search/suggest",
            { params: { query: { q } }, signal: controller.signal },
          );
          if (data) next = { status: "ready", options: data.suggestions };
        } catch {
          // Keep the search form usable when previews time out or go offline.
        }
        if (
          !controller.signal.aborted &&
          active.current?.controller === controller
        ) {
          active.current = null;
          setState(next);
        }
      })();
    }, 150);
    active.current = { controller, timer };
    return true;
  }

  return { ...state, request, cancel };
}
