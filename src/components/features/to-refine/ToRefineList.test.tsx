import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import type { ReactNode } from "react";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import { QueryClient, QueryClientProvider, keepPreviousData, useMutation, useQuery } from "@tanstack/react-query";
import ToRefineList from "./ToRefineList";

const SONG = { uuid: "00000000-0000-4000-8000-0000000000a1", title: "Song A", genre: { name: "Pop" } };
const UMBRELLA_TARGET = "g-umb";

let songsOnServer: (typeof SONG)[] = [];
const fetchMock = vi.fn();
const pickerSpy = vi.fn();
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
vi.mock("@components/features/curation/GenrePicker", () => ({
  default: (props: { label: string; onChange: (id: string, name: string, uuid: string) => void }) => {
    pickerSpy(props);
    return (
      <button type="button" onClick={() => props.onChange("Q2", "Rock", UMBRELLA_TARGET)}>
        {props.label}
      </button>
    );
  },
}));
vi.mock("@behindthemusictree/grow-core/transport", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useFetchWrapper: () => ({ fetch: fetchMock }),
  usePlaybackQuery: ({
    queryKey,
    queryFn,
    schema,
    placeholderData,
  }: {
    queryKey: unknown[];
    queryFn: (fetch: unknown) => Promise<unknown>;
    schema: { parse: (v: unknown) => unknown };
    placeholderData?: typeof keepPreviousData;
  }) => useQuery({ queryKey, queryFn: async () => schema.parse(await queryFn(fetchMock)), placeholderData }),
  useValidatedMutation: (options: {
    outputSchema: { parse: (value: unknown) => unknown };
    mutationFn: (input: unknown) => Promise<unknown>;
  }) =>
    useMutation({
      ...options,
      mutationFn: async (input: unknown) => options.outputSchema.parse(await options.mutationFn(input)),
    }),
}));

const listPage = () => ({
  overallTotal: songsOnServer.length,
  next: null,
  previous: null,
  results: songsOnServer,
  page: 1,
  pageSize: 20,
  totalPages: 1,
});

function renderList() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  return render(<ToRefineList />, { wrapper });
}

describe("ToRefineList", () => {
  beforeEach(() => {
    songsOnServer = [SONG];
    fetchMock.mockReset();
    fetchMock.mockImplementation(async (path: string, _x: boolean, options?: { body?: string }) => {
      if (path === "library/songs/") return listPage();
      if (path === "library/songs/assign-genre/") {
        const body = JSON.parse(options?.body ?? "{}") as { songs: string[]; genre: string | null };
        if (body.genre === UMBRELLA_TARGET) {
          return {
            undoToken: "c0af8092-c2d1-4ff5-af52-59d405f59cef",
            previous: [{ uuid: SONG.uuid, genre: null, undoable: false }],
            warning: "umbrella",
          };
        }
        songsOnServer = songsOnServer.filter((song) => !body.songs.includes(song.uuid));
        return { undoToken: "c0af8092-c2d1-4ff5-af52-59d405f59cef", previous: [], warning: null };
      }
      throw new Error(`unexpected request ${path}`);
    });
    pickerSpy.mockClear();
    toastSuccess.mockClear();
    toastWarning.mockClear();
  });
  afterEach(cleanup);

  it("shows Affiner as pending and sends no second request while the write is in flight", async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const defaultImpl = fetchMock.getMockImplementation()!;
    fetchMock.mockImplementation((path, x, options) =>
      path === "library/songs/assign-genre/"
        ? gate.then(() => ({ undoToken: "c0af8092-c2d1-4ff5-af52-59d405f59cef", previous: [], warning: null }))
        : defaultImpl(path, x, options),
    );
    renderList();
    await screen.findByText("Song A");
    fireEvent.click(screen.getByRole("button", { name: "Subgenre of Song A" }));
    const affiner = screen.getByRole("button", { name: "Refine" });

    fireEvent.click(affiner);
    await waitFor(() => expect(affiner).toHaveAttribute("aria-busy", "true"));
    fireEvent.click(affiner);
    expect(fetchMock.mock.calls.filter(([path]) => path === "library/songs/assign-genre/")).toHaveLength(1);

    release();
    await waitFor(() => expect(affiner).not.toHaveAttribute("aria-busy", "true"));
  });

  it("re-enables Affiner after a failed write so the song can be retried", async () => {
    const defaultImpl = fetchMock.getMockImplementation()!;
    let assignCalls = 0;
    fetchMock.mockImplementation(async (path, x, options) => {
      if (path === "library/songs/assign-genre/" && assignCalls++ === 0) throw new Error("boom");
      return defaultImpl(path, x, options);
    });
    renderList();
    await screen.findByText("Song A");
    fireEvent.click(screen.getByRole("button", { name: "Subgenre of Song A" }));
    const affiner = screen.getByRole("button", { name: "Refine" });

    fireEvent.click(affiner);
    await waitFor(() => expect(toastError).toHaveBeenCalled());
    expect(affiner).not.toHaveAttribute("aria-busy", "true");
    expect(affiner).toBeEnabled();

    fireEvent.click(affiner);
    await waitFor(() =>
      expect(fetchMock.mock.calls.filter(([path]) => path === "library/songs/assign-genre/")).toHaveLength(2),
    );
  });

  it("keeps an umbrella-assigned song in the list, refetches it, and warns without blocking", async () => {
    renderList();
    await screen.findByText("Song A");
    fireEvent.click(screen.getByRole("button", { name: "Subgenre of Song A" }));
    fireEvent.click(screen.getByRole("button", { name: "Refine" }));

    await waitFor(() => expect(toastWarning).toHaveBeenCalledTimes(1));
    expect(toastWarning.mock.calls[0][0]).toBe("1 song assigned to an umbrella genre, still to refine");
    expect(JSON.parse(fetchMock.mock.calls.find(([path]) => path === "library/songs/assign-genre/")![2].body)).toEqual({
      songs: [SONG.uuid],
      genre: UMBRELLA_TARGET,
    });
    await waitFor(() => expect(fetchMock.mock.calls.filter(([path]) => path === "library/songs/")).toHaveLength(2));
    expect(screen.getByText("Song A")).toBeInTheDocument();
    expect(toastSuccess).not.toHaveBeenCalled();
  });

  it("drops the song once a leaf assignment removes it from the queue", async () => {
    renderList();
    await screen.findByText("Song A");
    fireEvent.click(screen.getByRole("button", { name: "Subgenre of Song A" }));
    fetchMock.mockImplementationOnce(async () => ({
      undoToken: "c0af8092-c2d1-4ff5-af52-59d405f59cef",
      previous: [],
      warning: null,
    }));
    songsOnServer = [];
    fireEvent.click(screen.getByRole("button", { name: "Refine" }));

    expect(await screen.findByText("Nothing to refine")).toBeInTheDocument();
    expect(toastWarning).not.toHaveBeenCalled();
    expect(toastSuccess).toHaveBeenCalledTimes(1);
  });

  it("asks the picker to warn about umbrellas instead of hiding them", async () => {
    renderList();
    await screen.findByText("Song A");

    expect(pickerSpy).toHaveBeenCalledWith(expect.objectContaining({ warnUmbrellas: true }));
  });

  describe("paging", () => {
    type Pending = { resolve: (value: unknown) => void; reject: (error: Error) => void };
    let requests: Map<number, Pending>;

    const pageOf = (n: number, title: string) => ({
      overallTotal: 2,
      next: null,
      previous: null,
      results: [{ uuid: `00000000-0000-4000-8000-00000000000${n}`, title, genre: null }],
      page: n,
      pageSize: 1,
      totalPages: 2,
    });

    beforeEach(() => {
      requests = new Map();
      fetchMock.mockImplementation(
        (_path: string, _x: boolean, _options: unknown, params: { page: number }) =>
          new Promise((resolve, reject) => requests.set(params.page, { resolve, reject })),
      );
    });

    it("keeps page one visible and busy while page two loads, then replaces it", async () => {
      renderList();
      await waitFor(() => expect(requests.has(1)).toBe(true));
      requests.get(1)?.resolve(pageOf(1, "Page one song"));
      requests.delete(1);
      expect(await screen.findByText("Page one song")).toBeInTheDocument();

      fireEvent.click(screen.getByRole("button", { name: "2" }));
      await waitFor(() => expect(requests.has(2)).toBe(true));
      expect(screen.getByText("Page one song")).toBeInTheDocument();
      expect(screen.getByRole("list")).toHaveAttribute("aria-busy", "true");
      expect(screen.queryByText("Nothing to refine")).not.toBeInTheDocument();

      requests.get(2)?.resolve(pageOf(2, "Page two song"));
      expect(await screen.findByText("Page two song")).toBeInTheDocument();
      expect(screen.getByRole("list")).toHaveAttribute("aria-busy", "false");
    });

    it("shows an error with a retry when a page fails, and recovers on retry", async () => {
      renderList();
      await waitFor(() => expect(requests.has(1)).toBe(true));
      requests.get(1)?.resolve(pageOf(1, "Page one song"));
      requests.delete(1);
      await screen.findByText("Page one song");

      fireEvent.click(screen.getByRole("button", { name: "2" }));
      await waitFor(() => expect(requests.has(2)).toBe(true));
      requests.get(2)?.reject(new Error("boom"));
      requests.delete(2);
      expect(await screen.findByRole("alert")).toHaveTextContent("Could not load songs.");

      fireEvent.click(screen.getByRole("button", { name: "Retry" }));
      await waitFor(() => expect(requests.has(2)).toBe(true));
      requests.get(2)?.resolve(pageOf(2, "Page two song"));
      expect(await screen.findByText("Page two song")).toBeInTheDocument();
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });

    it("keeps pagination next to the error of a failed page, so the previous page is reachable", async () => {
      renderList();
      await waitFor(() => expect(requests.has(1)).toBe(true));
      requests.get(1)?.resolve(pageOf(1, "Page one song"));
      requests.delete(1);
      await screen.findByText("Page one song");

      fireEvent.click(screen.getByRole("button", { name: "2" }));
      await waitFor(() => expect(requests.has(2)).toBe(true));
      requests.get(2)?.reject(new Error("boom"));
      requests.delete(2);
      expect(await screen.findByRole("alert")).toHaveTextContent("Could not load songs.");
      expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
      expect(screen.queryByRole("list")).not.toBeInTheDocument();

      fireEvent.click(screen.getByRole("button", { name: "1" }));
      expect(await screen.findByText("Page one song")).toBeInTheDocument();
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });

    it("offers no pagination when the first load fails", async () => {
      renderList();
      await waitFor(() => expect(requests.has(1)).toBe(true));
      requests.get(1)?.reject(new Error("boom"));
      expect(await screen.findByRole("alert")).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "2" })).not.toBeInTheDocument();
    });
  });
});
