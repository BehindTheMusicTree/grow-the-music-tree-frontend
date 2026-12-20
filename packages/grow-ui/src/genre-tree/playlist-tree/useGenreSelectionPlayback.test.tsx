import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook } from "@testing-library/react";

const { useTrackListMock, showPopupMock } = vi.hoisted(() => ({ useTrackListMock: vi.fn(), showPopupMock: vi.fn() }));

vi.mock("@behindthemusictree/grow-core/popup", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  usePopup: () => ({ showPopup: showPopupMock, hidePopup: vi.fn() }),
}));

vi.mock("@behindthemusictree/grow-core/genre-tree", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useTrackList: useTrackListMock,
}));

import { TrackListOriginType, TracksFailureAlreadyReportedError } from "@behindthemusictree/grow-core/genre-tree";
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
  });

  it("plays a genre selection and marks the genre as the playing node with its coverage", async () => {
    setOrigin(selectionOrigin(jazz, "reference", reference));
    const { result } = renderHook(() => useGenreSelectionPlayback({ scope: "reference" }));

    expect(result.current.playing).toEqual({ uuid: jazz.uuid, selectionKey: "genreAndSubgenres,global" });
    await result.current.play(jazz, reference);
    expect(playNewTrackListFromGenreSelection).toHaveBeenCalledWith(
      { genre: jazz.uuid, selection: reference }, "reference", { label: jazz.name },
    );
  });

  it("has no playing node when nothing or another origin plays", () => {
    const { result, rerender } = renderHook(() => useGenreSelectionPlayback({ scope: "reference" }));
    expect(result.current.playing).toBeNull();

    setOrigin({ type: TrackListOriginType.ARTIST, uuid: "a1" });
    rerender();
    expect(result.current.playing).toBeNull();
  });

  it("marks a genre only for the artist it is filtered by, and plays that artist's songs", async () => {
    setOrigin(selectionOrigin(jazz, "reference", reference, artist.uuid));
    const { result } = renderHook(() => useGenreSelectionPlayback({ scope: "reference", artist }));

    expect(result.current.playing).toEqual({ uuid: jazz.uuid, selectionKey: "genreAndSubgenres,global" });
    await result.current.play(jazz, reference);
    expect(playNewTrackListFromGenreSelection).toHaveBeenCalledWith(
      { genre: jazz.uuid, selection: reference, artistUuid: artist.uuid }, "reference", { label: jazz.name },
    );
  });

  it("ignores an origin of another artist, and a genre-only origin while an artist filters", () => {
    setOrigin(selectionOrigin(jazz, "reference", reference, "other"));
    const { result, rerender } = renderHook(() => useGenreSelectionPlayback({ scope: "reference", artist }));
    expect(result.current.playing).toBeNull();

    setOrigin(selectionOrigin(jazz, "reference", reference));
    rerender();
    expect(result.current.playing).toBeNull();
  });

  it("does not treat an origin with another scope as the current node", () => {
    const { result, rerender } = renderHook(() => useGenreSelectionPlayback({ scope: "reference" }));
    setOrigin(selectionOrigin(jazz, "invalid" as never, reference));
    rerender();
    expect(result.current.playing).toBeNull();
  });

  it("reports the played coverage and plays a requested coverage", async () => {
    const { result, rerender } = renderHook(() => useGenreSelectionPlayback({ scope: "reference" }));
    setOrigin(selectionOrigin(jazz, "reference", { coverage: "genreOnly" }));
    rerender();
    expect(result.current.playing).toEqual({ uuid: jazz.uuid, selectionKey: "genreOnly" });

    await result.current.play(other, { coverage: "genreOnly" });
    expect(playNewTrackListFromGenreSelection).toHaveBeenCalledWith(
      { genre: other.uuid, selection: { coverage: "genreOnly" } }, "reference", { label: other.name },
    );
  });

  it("shows the failure's real error code in a popup instead of rejecting", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    playNewTrackListFromGenreSelection.mockRejectedValueOnce(createAppErrorFromErrorCode(ErrorCode.BACKEND_UNAVAILABLE));
    const { result } = renderHook(() => useGenreSelectionPlayback({ scope: "reference" }));

    await expect(result.current.play(jazz)).resolves.toBeUndefined();
    expect(showPopupMock).toHaveBeenCalledTimes(1);
    expect(showPopupMock.mock.calls[0][0].props.errorCode).toBe(ErrorCode.BACKEND_UNAVAILABLE);
  });

  it("shows no second popup when the failure was already reported globally", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    playNewTrackListFromGenreSelection.mockRejectedValueOnce(new TracksFailureAlreadyReportedError());
    const { result } = renderHook(() => useGenreSelectionPlayback({ scope: "reference" }));

    await expect(result.current.play(jazz)).resolves.toBeUndefined();
    expect(showPopupMock).not.toHaveBeenCalled();
  });

  it("falls back to CLIENT_UNKNOWN for a non-AppError failure", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    playNewTrackListFromGenreSelection.mockRejectedValueOnce(new Error("boom"));
    const { result } = renderHook(() => useGenreSelectionPlayback({ scope: "reference" }));

    await result.current.play(jazz);
    expect(showPopupMock.mock.calls[0][0].props.errorCode).toBe(ErrorCode.CLIENT_UNKNOWN);
  });
});
