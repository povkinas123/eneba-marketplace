"use client";

import { useEffect, useState } from "react";
import { createBrowserApiClient } from "@/lib/api/browser";
import type { CheckoutAttempt } from "./types";

const checkInterval = 2_000;
const pollDuration = 60_000;

type PollState = "checking" | "paused" | "signed-out" | "not-found";

export function useOrderStatus(initial: CheckoutAttempt) {
  const [attempt, setAttempt] = useState(initial);
  const [pollState, setPollState] = useState<PollState>("checking");
  const [pollVersion, setPollVersion] = useState(0);
  const { attempt_id: attemptId, status } = attempt;

  useEffect(() => {
    if (status !== "pending") return;

    const controller = new AbortController();
    const api = createBrowserApiClient();
    const started = Date.now();
    let next: ReturnType<typeof setTimeout>;

    async function check() {
      try {
        const { data, response } = await api.GET("/v1/checkout/{attemptId}", {
          params: { path: { attemptId } },
          signal: controller.signal,
        });
        if (controller.signal.aborted) return;

        if (data) {
          setAttempt(data);
          if (data.status !== "pending") return;
        } else if (response.status === 401) {
          setPollState("signed-out");
          clearTimeout(deadline);
          return;
        } else if (response.status === 404) {
          setPollState("not-found");
          clearTimeout(deadline);
          return;
        }
      } catch {
        if (controller.signal.aborted) return;
      }

      if (Date.now() - started < pollDuration)
        next = setTimeout(() => void check(), checkInterval);
    }

    const deadline = setTimeout(() => {
      controller.abort();
      clearTimeout(next);
      setPollState("paused");
    }, pollDuration);
    next = setTimeout(() => void check(), checkInterval);

    return () => {
      controller.abort();
      clearTimeout(next);
      clearTimeout(deadline);
    };
  }, [attemptId, pollVersion, status]);

  function checkAgain() {
    setPollState("checking");
    setPollVersion((value) => value + 1);
  }

  return { attempt, pollState, checkAgain };
}
