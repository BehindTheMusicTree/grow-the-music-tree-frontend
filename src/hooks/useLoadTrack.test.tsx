import { renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { classifyBackendFailure } from "@behindthemusictree/grow-core/transport";
import { useLoadTrack } from "@hooks/useLoadTrack";

const { fetchLatest, refresh } = vi.hoisted(() => ({
  fetchLatest: vi.fn(),
  refresh: vi.fn().mockResolvedValue(null),
}));

vi.mock("@behindthemusictree/grow-core/transport", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@behindthemusictree/grow-core/transport")>()),
  usePlaybackFetch: () => ({ fetchLatest }),
  usePlaybackContext: () => ({ refresh }),
}));

describe("useLoadTrack", () => {
  afterEach(() => vi.restoreAllMocks());

  it("rejects a malformed song as a contract failure of the track load", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    fetchLatest.mockResolvedValue({ uuid: 1 });
    const { result } = renderHook(() => useLoadTrack(() => "https://backend.test"));

    const error: unknown = await result.current("song-1").then(() => null, (rejection: unknown) => rejection);

    expect(classifyBackendFailure(error, "query")).toMatchObject({ kind: "contract", route: "loadTrack" });
  });
});
