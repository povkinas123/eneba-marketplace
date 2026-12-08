import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { useSearchSuggest } from "./use-search-suggest";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function response(name: string) {
  return Response.json({
    suggestions: [
      { slug: "demo-title", name, platform: "Steam", region: "Global" },
    ],
  });
}

test("debounces input for 150 ms and ignores shorter queries", async () => {
  vi.useFakeTimers();
  const fetchMock = vi
    .fn<typeof fetch>()
    .mockResolvedValue(response("Elden Ring"));
  vi.stubGlobal("fetch", fetchMock);
  const { result } = renderHook(() => useSearchSuggest());

  act(() => {
    result.current.request("e");
  });
  await act(() => vi.advanceTimersByTimeAsync(150));
  expect(fetchMock).not.toHaveBeenCalled();

  act(() => {
    result.current.request("???");
  });
  await act(() => vi.advanceTimersByTimeAsync(150));
  expect(result.current.status).toBe("idle");
  expect(fetchMock).not.toHaveBeenCalled();

  act(() => {
    result.current.request("el");
  });
  await act(() => vi.advanceTimersByTimeAsync(120));
  act(() => {
    result.current.request("  ELDN -- ring! ");
  });
  await act(() => vi.advanceTimersByTimeAsync(149));
  expect(fetchMock).not.toHaveBeenCalled();
  await act(() => vi.advanceTimersByTimeAsync(1));
  const request = fetchMock.mock.calls[0]?.[0];
  expect(request).toBeInstanceOf(Request);
  expect(request).toMatchObject({
    url: new URL("/api/v1/search/suggest?q=eldn%20ring", window.location.origin)
      .href,
  });
  expect(result.current).toMatchObject({
    status: "ready",
    options: [{ name: "Elden Ring" }],
  });
});

test("aborts on the next keystroke and ignores late responses", async () => {
  vi.useFakeTimers();
  const first = Promise.withResolvers<Response>();
  const second = Promise.withResolvers<Response>();
  const fetchMock = vi
    .fn<typeof fetch>()
    .mockReturnValueOnce(first.promise)
    .mockReturnValueOnce(second.promise);
  vi.stubGlobal("fetch", fetchMock);
  const { result, unmount } = renderHook(() => useSearchSuggest());

  act(() => {
    result.current.request("eldn");
  });
  await act(() => vi.advanceTimersByTimeAsync(150));
  const previous = fetchMock.mock.calls[0]?.[0] as Request | undefined;
  expect(previous?.signal.aborted).toBe(false);

  act(() => {
    result.current.request("minecraf");
  });
  expect(previous?.signal.aborted).toBe(true);
  expect(result.current.status).toBe("loading");
  await act(() => vi.advanceTimersByTimeAsync(150));
  await act(async () => {
    second.resolve(response("Minecraft"));
    await second.promise;
  });
  expect(result.current).toMatchObject({
    status: "ready",
    options: [{ name: "Minecraft" }],
  });
  await act(async () => {
    first.resolve(response("Elden Ring"));
    await first.promise;
  });
  expect(result.current).toMatchObject({
    status: "ready",
    options: [{ name: "Minecraft" }],
  });

  const pending = Promise.withResolvers<Response>();
  fetchMock.mockReturnValueOnce(pending.promise);
  act(() => {
    result.current.request("cyberpnk");
  });
  await act(() => vi.advanceTimersByTimeAsync(150));
  const latest = fetchMock.mock.calls[2]?.[0] as Request | undefined;
  expect(latest?.signal.aborted).toBe(false);
  unmount();
  expect(latest?.signal.aborted).toBe(true);
});
