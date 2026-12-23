import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import type { ReactNode } from "react";
import { renderHook, act, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider, useMutation } from "@tanstack/react-query";
import { genreQueryKeys, libraryQueryKeys } from "@behindthemusictree/grow-core/genre-tree";
import { useAliasGenre } from "@hooks/curation/useAliasGenre";
import { useAssignSongGenre } from "@hooks/curation/useAssignSongGenre";
import { useEssentialSongs } from "@hooks/curation/useEssentialSongs";
import { useExcludeGenre } from "@hooks/curation/useExcludeGenre";
import { useSetGenreRoot } from "@hooks/curation/useSetGenreRoot";
import { useUpdateGenreSummary } from "@hooks/curation/useUpdateGenreSummary";
import { useUpdateSongVideo } from "@hooks/curation/useUpdateSongVideo";
import { AssignSongGenreOutputSchema } from "@schemas/api/curation";
import { makeGenreUuid } from "@behindthemusictree/grow-core/genre-tree/testing";

const fetchMock = vi.fn();
const undoFetchMock = vi.fn();
const toastSuccess = vi.fn();
const toastWarning = vi.fn();
const toastError = vi.fn();

vi.mock("sonner", () => ({
  toast: {
    success: (...args: unknown[]) => toastSuccess(...args),
    warning: (...args: unknown[]) => toastWarning(...args),
    error: (...args: unknown[]) => toastError(...args),
  },
}));
vi.mock("@lib/site-urls", () => ({ getGrowBackendBaseUrl: () => "/api" }));
vi.mock("@behindthemusictree/grow-core/transport", async (importOriginal) => ({
  createServerFailure: (await importOriginal<typeof import("@behindthemusictree/grow-core/transport")>()).createServerFailure,
  isReportedByServer: (await importOriginal<typeof import("@behindthemusictree/grow-core/transport")>()).isReportedByServer,
  INLINE_ERROR_META: { errorDisplay: "inline" },
  useFetchWrapper: () => ({ fetch: fetchMock }),
  useValidatedMutation: (options: {
    outputSchema: { parse: (value: unknown) => unknown };
    mutationFn: (input: unknown) => Promise<unknown>;
  }) =>
    useMutation({ ...options, mutationFn: async (input: unknown) => options.outputSchema.parse(await options.mutationFn(input)) }),
}));

function setup<T>(useHook: () => T) {
  const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  return { queryClient, ...renderHook(useHook, { wrapper }) };
}

const genreDetailed = (uuid: string, parent: { uuid: string; name: string } | null) => ({
  uuid,
  name: "Folk",
  wikidataId: null,
  tmtId: null,
  summary: null,
  parent: parent && { ...parent, isOverview: false },
  ascendants: [],
  ancestorEdges: [],
  isOverview: false,
  root: { uuid: parent?.uuid ?? uuid, name: parent?.name ?? "Folk", wikidataId: null, tmtId: null },
  children: [],
  criteriaPlaylist: { uuid: makeGenreUuid("p1"), name: "Folk", genreOnlyTracksCount: 0, genreAndSubgenresTracksCount: { all: 0 } },
  tracksCount: 0,
  side: null,
  essentialSongs: [],
  createdOn: "2026-01-01T00:00:00Z",
  updatedOn: null,
  catalogue: { genreOnlyTracksCount: 0, genreAndSubgenresTracksCount: { all: 0 } },
});

async function run<T extends { mutate: (input: never) => void }>(hook: { current: T }, input: unknown) {
  act(() => hook.current.mutate(input as never));
  await waitFor(() => expect(toastSuccess.mock.calls.length + toastWarning.mock.calls.length).toBeGreaterThan(0));
  return (toastWarning.mock.calls.at(-1) ?? toastSuccess.mock.calls.at(-1)) as [string, { action?: { onClick: () => void } }];
}

describe("curation hooks", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal("fetch", undoFetchMock);
    fetchMock.mockResolvedValue({ uuid: "g1", previous: [{ uuid: "r1", genre: "old", undoable: true }] });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("aliases a genre", async () => {
    const { result } = setup(useAliasGenre);
    const [message] = await run(result, { uuid: "g1", target: "g2" });
    expect(message).toBe("Genre merged into its alias target");
    expect(fetchMock.mock.calls[0][0]).toBe("genres/g1/alias-of/");
  });

  it("excludes a genre", async () => {
    const { result } = setup(useExcludeGenre);
    const [message] = await run(result, { uuid: "g1", category: "theme" });
    expect(message).toBe("Genre excluded");
  });

  it("makes a genre a root without offering an undo", async () => {
    fetchMock.mockResolvedValueOnce(genreDetailed(makeGenreUuid("g1"), null));
    const { result } = setup(useSetGenreRoot);
    const [message, options] = await run(result, { uuid: makeGenreUuid("g1"), name: "Folk" });
    expect(message).toBe("Made Folk a root");
    expect(options.action).toBeUndefined();
    expect(fetchMock.mock.calls[0][0]).toBe(`genres/${makeGenreUuid("g1")}/`);
    expect(fetchMock.mock.calls[0][2].method).toBe("PUT");
    expect(JSON.parse(fetchMock.mock.calls[0][2].body)).toEqual({ parent: null });
  });

  it("reports an error when the genre PUT answers an incomplete genre", async () => {
    fetchMock.mockResolvedValueOnce({ uuid: makeGenreUuid("g1") });
    const { result } = setup(useSetGenreRoot);

    act(() => result.current.mutate({ uuid: makeGenreUuid("g1"), name: "Folk" }));

    await waitFor(() => expect(toastError).toHaveBeenCalled());
    expect(toastSuccess).not.toHaveBeenCalled();
  });

  it("updates the summary optimistically and undoes it", async () => {
    fetchMock.mockResolvedValue(genreDetailed(makeGenreUuid("g1"), { uuid: makeGenreUuid("g2"), name: "Music" }));
    const { result, queryClient } = setup(useUpdateGenreSummary);
    queryClient.setQueryData(genreQueryKeys.reference.overview(makeGenreUuid("g1")), { summary: "old" });
    const [message, options] = await run(result, { uuid: makeGenreUuid("g1"), summary: "new", previous: "old" });
    expect(message).toBe("Summary saved");
    act(() => options.action?.onClick());
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(JSON.parse(fetchMock.mock.calls[1][2].body)).toEqual({ summary: "old" });
  });

  it("updates essential tracks optimistically and undoes them", async () => {
    fetchMock.mockResolvedValue(genreDetailed(makeGenreUuid("g1"), null));
    const { result, queryClient } = setup(useEssentialSongs);
    queryClient.setQueryData(genreQueryKeys.reference.overview(makeGenreUuid("g1")), { essentialSongs: [] });
    const track = { uuid: "t1", title: "T" };
    const [message, options] = await run(result, { uuid: makeGenreUuid("g1"), tracks: [track], previous: [] });
    expect(message).toBe("Essential songs updated");
    act(() => options.action?.onClick());
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(JSON.parse(fetchMock.mock.calls[1][2].body)).toEqual({ essentialSongs: [] });
  });

  it.each([
    [1, "1 song moved"],
    [2, "2 songs moved"],
  ])("assigns %s song(s) and undoes the move", async (count, expected) => {
    const { result, queryClient } = setup(() => useAssignSongGenre("moved"));
    const prefix = libraryQueryKeys.reference.songs.all[0];
    queryClient.setQueryData([prefix, "/api", "genre", "old"], { pages: [{ tracks: [{ uuid: "r1" }], total: 2 }] });
    queryClient.setQueryData([prefix, "/api", "genre", "g2"], { pages: [{ tracks: [{ uuid: "r1" }], total: 2 }] });
    const songs = Array.from({ length: count }, (_, index) => `r${index + 1}`);
    const [message, options] = await run(result, { songs, genre: "g2" });
    expect(message).toBe(expected);
    act(() => options.action?.onClick());
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(JSON.parse(fetchMock.mock.calls[1][2].body)).toEqual({ songs, genre: "old" });
  });

  it("restores a mixed batch through the server token", async () => {
    const undoToken = "c0af8092-c2d1-4ff5-af52-59d405f59cef";
    const assignment = {
      undoToken,
      previous: [{ uuid: "r1", genre: "a", undoable: false }, { uuid: "r2", genre: null, undoable: false }],
    };
    fetchMock.mockResolvedValueOnce(AssignSongGenreOutputSchema.parse(assignment));
    undoFetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
    const { result } = setup(() => useAssignSongGenre("unlinked"));
    const [message, options] = await run(result, { songs: ["r1", "r2"], genre: null });

    expect(message).toBe("2 songs unlinked");
    expect(options.action).toBeDefined();
    act(() => options.action?.onClick());
    await waitFor(() => expect(toastSuccess).toHaveBeenLastCalledWith("Song genre changes restored", { action: undefined }));
    expect(undoFetchMock).toHaveBeenCalledWith("/api/library/songs/assign-genre/undo/", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ undoToken }),
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it.each([
    [409, "A song changed since this edit. Reload to see the current genres."],
    [404, "This edit can no longer be undone."],
  ])("refreshes song data when the server declines undo (%s)", async (status, message) => {
    fetchMock.mockResolvedValueOnce({ undoToken: "c0af8092-c2d1-4ff5-af52-59d405f59cef", previous: [] });
    undoFetchMock.mockResolvedValueOnce(new Response(null, { status }));
    const { result, queryClient } = setup(() => useAssignSongGenre("moved"));
    const [, options] = await run(result, { songs: ["r1"], genre: "g2" });
    const key = [libraryQueryKeys.reference.songs.all[0], "/api", "genre", "g2"];
    queryClient.setQueryData(key, []);

    act(() => options.action?.onClick());

    await waitFor(() => expect(queryClient.getQueryState(key)?.isInvalidated).toBe(true));
    expect(toastError).toHaveBeenCalledWith(message);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(undoFetchMock).toHaveBeenCalledTimes(1);
  });

  it("rejects a failed undo with a reportable server failure", async () => {
    fetchMock.mockResolvedValueOnce({ undoToken: "c0af8092-c2d1-4ff5-af52-59d405f59cef", previous: [] });
    undoFetchMock.mockResolvedValueOnce(new Response(null, { status: 503 }));
    const { result, queryClient } = setup(() => useAssignSongGenre("moved"));
    const [, options] = await run(result, { songs: ["r1"], genre: "g2" });

    act(() => options.action?.onClick());

    await waitFor(() => expect(toastError).toHaveBeenCalledWith("Could not undo the song genre changes."));
    const error = queryClient.getMutationCache().getAll().at(-1)?.state.error;
    const { classifyBackendFailure } = await vi.importActual<typeof import("@behindthemusictree/grow-core/transport")>(
      "@behindthemusictree/grow-core/transport",
    );
    expect(classifyBackendFailure(error, "mutation")).toMatchObject({ kind: "server", status: 503 });
  });

  it("warns, without blocking, when the target is an umbrella, and keeps undo", async () => {
    const undoToken = "c0af8092-c2d1-4ff5-af52-59d405f59cef";
    fetchMock.mockResolvedValueOnce({
      undoToken,
      previous: [{ uuid: "r1", genre: "old", undoable: false }],
      warning: "umbrella",
    });
    undoFetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
    const { result } = setup(() => useAssignSongGenre("refined"));
    const [message, options] = await run(result, { songs: ["r1"], genre: "g-umb" });

    expect(toastSuccess).not.toHaveBeenCalled();
    expect(message).toBe("1 song assigned to an umbrella genre, still to refine");
    expect(options.action).toBeDefined();
    act(() => options.action?.onClick());
    await waitFor(() => expect(undoFetchMock).toHaveBeenCalledTimes(1));
    expect(JSON.parse(undoFetchMock.mock.calls[0][1].body)).toEqual({ undoToken });
  });

  it("reports a leaf assignment as a success with no warning", async () => {
    fetchMock.mockResolvedValueOnce({ undoToken: "c0af8092-c2d1-4ff5-af52-59d405f59cef", previous: [], warning: null });
    const { result } = setup(() => useAssignSongGenre("refined"));
    const [message] = await run(result, { songs: ["r1"], genre: "g-leaf" });

    expect(toastWarning).not.toHaveBeenCalled();
    expect(message).toBe("1 song refined");
  });

  it("keeps a song in an umbrella list after assignment until the list refetches", async () => {
    fetchMock.mockResolvedValueOnce({ undoToken: "c0af8092-c2d1-4ff5-af52-59d405f59cef", previous: [], warning: "umbrella" });
    const { result, queryClient } = setup(() => useAssignSongGenre("refined"));
    const key = ["toRefineSongs", 1];
    queryClient.setQueryData(key, { results: [{ uuid: "r1" }] });
    await run(result, { songs: ["r1"], genre: "g-umb" });

    await waitFor(() => expect(queryClient.getQueryState(key)?.isInvalidated).toBe(true));
    expect(queryClient.getQueryData(key)).toEqual({ results: [{ uuid: "r1" }] });
  });

  it("offers no undo when moved songs came from several genres", async () => {
    fetchMock.mockResolvedValue({
      previous: [
        { uuid: "r1", genre: "a", undoable: true },
        { uuid: "r2", genre: "b", undoable: true },
      ],
    });
    const { result } = setup(() => useAssignSongGenre("moved"));
    const [, options] = await run(result, { songs: ["r1", "r2"], genre: "g2" });
    expect(options.action).toBeUndefined();
  });

  it("offers no undo when a previous genre cannot be restored", async () => {
    fetchMock.mockResolvedValue({ previous: [{ uuid: "r1", genre: "old", undoable: false }] });
    const { result } = setup(() => useAssignSongGenre("moved"));
    const [, options] = await run(result, { songs: ["r1"], genre: "g2" });
    expect(options.action).toBeUndefined();
  });

  it("removes unlinked songs from every genre list but leaves moves to invalidation", async () => {
    const prefix = libraryQueryKeys.reference.songs.all[0];
    const key = [prefix, "/api", "genre", "old"];
    fetchMock.mockImplementation(() => new Promise(() => undefined));

    const unlink = setup(() => useAssignSongGenre("unlinked"));
    unlink.queryClient.setQueryData(key, { pages: [{ tracks: [{ uuid: "r1" }, { uuid: "r2" }], total: 2 }] });
    act(() => unlink.result.current.mutate({ songs: ["r1"], genre: null }));
    await waitFor(() =>
      expect(unlink.queryClient.getQueryData(key)).toEqual({ pages: [{ tracks: [{ uuid: "r2" }], total: 1 }] }),
    );

    const move = setup(() => useAssignSongGenre("moved"));
    const original = { pages: [{ tracks: [{ uuid: "r1" }], total: 1 }] };
    move.queryClient.setQueryData(key, original);
    act(() => move.result.current.mutate({ songs: ["r1"], genre: "g2" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(move.queryClient.getQueryData(key)).toBe(original);
  });

  it("updates a song video and undoes it", async () => {
    const { result, queryClient } = setup(useUpdateSongVideo);
    const prefix = libraryQueryKeys.reference.songs.all[0];
    queryClient.setQueryData([prefix, "/api", "genre", "g1"], { pages: [{ tracks: [{ uuid: "r1" }, { uuid: "r2" }], total: 2 }] });
    const video = { youtubeVideoId: "abc", youtubeUnplayableReason: null };
    const previous = { youtubeVideoId: null, youtubeUnplayableReason: null };
    const [message, options] = await run(result, { uuid: "r1", video, previous });
    expect(message).toBe("Video updated");
    const cached = queryClient.getQueryData([prefix, "/api", "genre", "g1"]) as { pages: { tracks: { uuid: string; youtubeVideoId?: string }[] }[] };
    expect(cached.pages[0].tracks[0].youtubeVideoId).toBe("abc");
    expect(cached.pages[0].tracks[1].youtubeVideoId).toBeUndefined();
    act(() => options.action?.onClick());
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(JSON.parse(fetchMock.mock.calls[1][2].body)).toEqual(previous);
  });
});
