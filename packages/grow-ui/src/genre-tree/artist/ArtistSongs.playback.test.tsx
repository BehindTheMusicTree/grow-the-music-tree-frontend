import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import ArtistSongs from "./ArtistSongs";

const song = (uuid: string) => ({ uuid, title: uuid, artists: null, youtubeVideo: { id: `v-${uuid}`, unplayableReason: null } });

vi.mock("@behindthemusictree/grow-core/transport", () => ({
  INLINE_ERROR_META: { errorDisplay: "inline" },
  PaginatedResponseSchema: () => null,
  usePlaybackQuery: ({ queryKey }: { queryKey: unknown[] }) =>
    useQuery({ queryKey, queryFn: () => ({ results: [song("failed"), song("fine")], page: 1, totalPages: 1 }) }),
}));
vi.mock("@behindthemusictree/grow-core/player", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  usePlayer: () => ({ playerTrackObject: null, hasPlaybackFailure: (videoId: string) => videoId === "v-failed" }),
}));
vi.mock("@behindthemusictree/grow-core/genre-tree", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useTrackList: () => ({ selectedTrack: null }),
}));

describe("ArtistSongs rows", () => {
  afterEach(cleanup);

  it("greys out a song the player remembers as failed", async () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <ArtistSongs artist={{ uuid: "a1", name: "Band" }} getBackendBaseUrl={() => "/api"} renderArtistLink={({ name }) => name} />
      </QueryClientProvider>,
    );

    expect(await screen.findByRole("button", { name: "Play failed" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Play fine" })).toBeEnabled();
  });
});
