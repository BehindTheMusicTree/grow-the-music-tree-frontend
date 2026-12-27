import { describe, it, expect, vi, beforeEach, type Mock } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { MutationCache, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";

const { useTrackListMock } = vi.hoisted(() => ({ useTrackListMock: vi.fn() }));

let onMutationError: Mock<(error: Error, variables: unknown, context: unknown, mutation: unknown) => unknown>;
let queryClient: QueryClient;
const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
);

vi.mock("@behindthemusictree/grow-core/genre-tree", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useTrackList: useTrackListMock,
}));

import { TrackListOriginType } from "@behindthemusictree/grow-core/genre-tree";
import { makeGenreUuid } from "@behindthemusictree/grow-core/genre-tree/testing";
import { createAppErrorFromErrorCode, ErrorCode } from "@behindthemusictree/grow-core/transport";
import { useGenreSelectionPlayback } from "./useGenreSelectionPlayback";

const jazz = { uuid: makeGenreUuid("jazz"), name: "Jazz" };
const other = { uuid: makeGenreUuid("other"), name: "Other" };
const reference = { coverage: "genreAndSubgenres" as const, subgenres: "global" as const };
const artist = { uuid: "a1", name: "Band" };

// The origin shape the hook reads: its type, scope and the selection it was queued with.
const selectionOrigin = (genre: { uuid: string }, scope: "reference", selection?: object, artistUuid?: string) => ({
  type: TrackListOriginType.GENRE_SELECTION,
  scope,
  selection: { genre: genre.uuid, selection, ...(artistUuid && { artistUuid }) },
});

describe("useGenreSelectionPlayback", () => {
  const playNewTrackListFromGenreSelection = vi.fn().mockResolvedValue(undefined);
  const setOrigin = (origin: unknown) =>
    useTrackListMock.mockReturnValue({
      trackList: origin ? { origin } : null,
      playNewTrackListFromGenreSelection,
    });

  beforeEach(() => {
    vi.clearAllMocks();
    setOrigin(null);
    onMutationError = vi.fn<(error: Error, variables: unknown, context: unknown, mutation: unknown) => unknown>();
    queryClient = new QueryClient({ mutationCache: new MutationCache({ onError: onMutationError }) });
  });

  it("plays a genre selection and marks the genre as the playing node with its coverage", async () => {
    setOrigin(selectionOrigin(jazz, "reference", reference));
    const { result } = renderHook(() => useGenreSelectionPlayback({ scope: "reference" }), { wrapper });

    expect(result.current.playing).toEqual({ uuid: jazz.uuid, selectionKey: "genreAndSubgenres,global" });
    result.current.play(jazz, reference);
    await waitFor(() => expect(playNewTrackListFromGenreSelection).toHaveBeenCalled());
    expect(playNewTrackListFromGenreSelection).toHaveBeenCalledWith(
      { genre: jazz.uuid, selection: reference }, "reference", { label: jazz.name },
    );
  });

  it("has no playing node when nothing or another origin plays", () => {
    const { result, rerender } = renderHook(() => useGenreSelectionPlayback({ scope: "reference" }), { wrapper });
    expect(result.current.playing).toBeNull();

    setOrigin({ type: TrackListOriginType.ARTIST, uuid: "a1" });
    rerender();
    expect(result.current.playing).toBeNull();
  });

  it("marks a genre only for the artist it is filtered by, and plays that artist's songs", async () => {
    setOrigin(selectionOrigin(jazz, "reference", reference, artist.uuid));
    const { result } = renderHook(() => useGenreSelectionPlayback({ scope: "reference", artist }), { wrapper });

    expect(result.current.playing).toEqual({ uuid: jazz.uuid, selectionKey: "genreAndSubgenres,global" });
    result.current.play(jazz, reference);
    await waitFor(() => expect(playNewTrackListFromGenreSelection).toHaveBeenCalled());
    expect(playNewTrackListFromGenreSelection).toHaveBeenCalledWith(
      { genre: jazz.uuid, selection: reference, artistUuid: artist.uuid }, "reference", { label: jazz.name },
    );
  });

  it("ignores an origin of another artist, and a genre-only origin while an artist filters", () => {
    setOrigin(selectionOrigin(jazz, "reference", reference, "other"));
    const { result, rerender } = renderHook(() => useGenreSelectionPlayback({ scope: "reference", artist }), { wrapper });
    expect(result.current.playing).toBeNull();

    setOrigin(selectionOrigin(jazz, "reference", reference));
    rerender();
    expect(result.current.playing).toBeNull();
  });

  it("does not treat an origin with another scope as the current node", () => {
    const { result, rerender } = renderHook(() => useGenreSelectionPlayback({ scope: "reference" }), { wrapper });
    setOrigin(selectionOrigin(jazz, "invalid" as never, reference));
    rerender();
    expect(result.current.playing).toBeNull();
  });

  it("reports the played coverage and plays a requested coverage", async () => {
    const { result, rerender } = renderHook(() => useGenreSelectionPlayback({ scope: "reference" }), { wrapper });
    setOrigin(selectionOrigin(jazz, "reference", { coverage: "genreOnly" }));
    rerender();
    expect(result.current.playing).toEqual({ uuid: jazz.uuid, selectionKey: "genreOnly" });

    result.current.play(other, { coverage: "genreOnly" });
    await waitFor(() => expect(playNewTrackListFromGenreSelection).toHaveBeenCalled());
    expect(playNewTrackListFromGenreSelection).toHaveBeenCalledWith(
      { genre: other.uuid, selection: { coverage: "genreOnly" } }, "reference", { label: other.name },
    );
  });

  it("reports a failed play to the mutation fallback instead of a popup", async () => {
    const failure = createAppErrorFromErrorCode(ErrorCode.BACKEND_UNAVAILABLE);
    playNewTrackListFromGenreSelection.mockRejectedValueOnce(failure);
    const { result } = renderHook(() => useGenreSelectionPlayback({ scope: "reference" }), { wrapper });

    result.current.play(jazz);
    await waitFor(() => expect(onMutationError).toHaveBeenCalledTimes(1));
    expect(onMutationError.mock.calls[0][0]).toBe(failure);
  });

  it("reports a non-AppError failure to the mutation fallback too", async () => {
    const failure = new Error("boom");
    playNewTrackListFromGenreSelection.mockRejectedValueOnce(failure);
    const { result } = renderHook(() => useGenreSelectionPlayback({ scope: "reference" }), { wrapper });

    result.current.play(jazz);
    await waitFor(() => expect(onMutationError).toHaveBeenCalledTimes(1));
    expect(onMutationError.mock.calls[0][0]).toBe(failure);
  });
});
