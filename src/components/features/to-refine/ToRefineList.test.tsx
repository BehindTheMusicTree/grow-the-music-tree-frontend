import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import type { ReactNode } from "react";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import { QueryClient, QueryClientProvider, useMutation, useQuery } from "@tanstack/react-query";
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
  usePlaybackQuery: ({ queryKey, queryFn, schema }: { queryKey: unknown[]; queryFn: (fetch: unknown) => Promise<unknown>; schema: { parse: (v: unknown) => unknown } }) =>
    useQuery({ queryKey, queryFn: async () => schema.parse(await queryFn(fetchMock)) }),
  useValidatedMutation: (options: {
    outputSchema: { parse: (value: unknown) => unknown };
    mutationFn: (input: unknown) => Promise<unknown>;
  }) =>
    useMutation({ ...options, mutationFn: async (input: unknown) => options.outputSchema.parse(await options.mutationFn(input)) }),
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
  const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  return render(<ToRefineList />, { wrapper });
}

describe("ToRefineList", () => {
  beforeEach(() => {
    songsOnServer = [SONG];
    fetchMock.mockReset();
    fetchMock.mockImplementation(async (path: string, _auth: boolean, _x: boolean, options?: { body?: string }) => {
      if (path === "library/songs/") return listPage();
      if (path === "library/songs/assign-genre/") {
        const body = JSON.parse(options?.body ?? "{}") as { songs: string[]; genre: string | null };
        if (body.genre === UMBRELLA_TARGET) {
          return { undoToken: "c0af8092-c2d1-4ff5-af52-59d405f59cef", previous: [{ uuid: SONG.uuid, genre: null, undoable: false }], warning: "umbrella" };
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

  it("keeps an umbrella-assigned song in the list, refetches it, and warns without blocking", async () => {
    renderList();
    await screen.findByText("Song A");
    fireEvent.click(screen.getByRole("button", { name: "Sous-genre de Song A" }));
    fireEvent.click(screen.getByRole("button", { name: "Affiner" }));

    await waitFor(() => expect(toastWarning).toHaveBeenCalledTimes(1));
    expect(toastWarning.mock.calls[0][0]).toBe("1 song assigned to an umbrella genre, still to refine");
    expect(JSON.parse(fetchMock.mock.calls.find(([path]) => path === "library/songs/assign-genre/")![3].body)).toEqual({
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
    fireEvent.click(screen.getByRole("button", { name: "Sous-genre de Song A" }));
    fetchMock.mockImplementationOnce(async () => ({ undoToken: "c0af8092-c2d1-4ff5-af52-59d405f59cef", previous: [], warning: null }));
    songsOnServer = [];
    fireEvent.click(screen.getByRole("button", { name: "Affiner" }));

    expect(await screen.findByText("Rien à affiner")).toBeInTheDocument();
    expect(toastWarning).not.toHaveBeenCalled();
    expect(toastSuccess).toHaveBeenCalledTimes(1);
  });

  it("asks the picker to warn about umbrellas instead of hiding them", async () => {
    renderList();
    await screen.findByText("Song A");

    expect(pickerSpy).toHaveBeenCalledWith(expect.objectContaining({ warnUmbrellas: true }));
  });
});
