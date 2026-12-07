import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HealthButton } from "./health-button";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("HealthButton", () => {
  it("rechecks health from the browser and displays the response", async () => {
    const pending = Promise.withResolvers<Response>();
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockReturnValueOnce(pending.promise);
    vi.stubGlobal("fetch", fetchMock);

    render(<HealthButton />);
    const button = screen.getByRole("button", { name: "Recheck from browser" });
    const status = screen.getByRole("status", { name: "Browser status" });
    expect(status).toHaveTextContent("Ready to check");

    fireEvent.click(button);
    expect(button).toBeDisabled();
    expect(status).toHaveTextContent("Checking…");
    expect(fetchMock.mock.calls[0]?.[0]).toMatchObject({
      method: "GET",
      url: new URL("/api/v1/healthz", window.location.origin).href,
    });

    pending.resolve(Response.json({ status: "ok" }));
    expect(await screen.findByText("ok")).toBe(status);
    expect(button).toBeEnabled();
  });

  it("allows retry after a network failure", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>().mockRejectedValueOnce(new Error("Offline")),
    );

    render(<HealthButton />);
    const button = screen.getByRole("button", { name: "Recheck from browser" });
    fireEvent.click(button);

    expect(await screen.findByText("Unavailable")).toHaveAccessibleName(
      "Browser status",
    );
    expect(button).toBeEnabled();
  });
});
