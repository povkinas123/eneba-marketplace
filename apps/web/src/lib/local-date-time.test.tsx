import "@testing-library/jest-dom/vitest";
import { cleanup, render, within } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, expect, test, vi } from "vitest";

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
});

test("switches from server UTC to the local calendar day after hydration", async () => {
  vi.stubEnv("TZ", "Pacific/Auckland");
  const { LocalDateTime } = await import("./local-date-time");
  const dateTime = "2026-08-01T13:15:00Z";
  const timestamp = <LocalDateTime dateTime={dateTime} />;
  const container = document.createElement("div");
  container.innerHTML = renderToString(timestamp);
  const serverTime = within(container).getByText("Aug 1, 2026, 1:15 PM UTC");
  expect(serverTime).toHaveAttribute("datetime", dateTime);

  const onRecoverableError = vi.fn();
  render(timestamp, { container, hydrate: true, onRecoverableError });

  const localTime = within(container).getByText("Aug 2, 2026, 1:15 AM");
  expect(localTime).toBe(serverTime);
  expect(localTime).toHaveAttribute("datetime", dateTime);
  expect(onRecoverableError).not.toHaveBeenCalled();
});
