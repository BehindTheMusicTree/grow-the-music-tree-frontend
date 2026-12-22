import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import LinkSongsDialog from "./LinkSongsDialog";
import type { CuratedGenre } from "./GenreCurationProvider";

const { fetchMock } = vi.hoisted(() => ({ fetchMock: vi.fn() }));

vi.mock("@behindthemusictree/grow-core/transport", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useFetchWrapper: () => ({ fetch: fetchMock }),
}));
vi.mock("@behindthemusictree/grow-core/genre-tree", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useSongSearch: () => ({ songs: [], pending: false, isError: false, retry: vi.fn() }),
}));
vi.mock("@hooks/curation/useAssignSongGenre", () => ({
  useAssignSongGenre: () => ({ mutate: vi.fn(), isPending: false }),
}));
vi.mock("@lib/site-urls", () => ({ getGrowBackendBaseUrl: () => "https://api.example.com" }));

const genre = { uuid: "g1", name: "Basque music" } as CuratedGenre;

function renderDialog() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <LinkSongsDialog genre={genre} onClose={vi.fn()} />
    </QueryClientProvider>,
  );
}

describe("LinkSongsDialog", () => {
  afterEach(() => {
    cleanup();
    fetchMock.mockReset();
  });

  it("offers a Retry that reloads the suggestions instead of an empty list", async () => {
    fetchMock.mockRejectedValueOnce(new Error("Network down"));
    renderDialog();

    expect(await screen.findByRole("alert")).toHaveTextContent("Could not load suggestions.");
    expect(screen.getByRole("tab", { name: "search" })).toBeEnabled();

    fetchMock.mockResolvedValueOnce([]);
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));

    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
