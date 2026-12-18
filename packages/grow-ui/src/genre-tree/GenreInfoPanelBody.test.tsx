import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { GenreCatalogueCountsSchema } from "@behindthemusictree/grow-core/genre-tree";
import { makeGenreUuid } from "@behindthemusictree/grow-core/genre-tree/testing";
import { render } from "../test-utils";
import { GenreInfoPanelBody } from "./GenreInfoPanelBody";

vi.mock("@behindthemusictree/grow-core/player", () => ({
  usePlayer: () => ({ isPlaying: false, setIsPlaying: vi.fn() }),
}));
vi.mock("./GenreDetailExtras", () => ({ GenreDetailExtras: () => null }));

const counts = (direct: number, global: number) => ({
  genreOnlyTracksCount: direct,
  genreAndSubgenresTracksCount: { global, regional: direct, all: global },
});

const genreUuid = makeGenreUuid("genre");

function renderPanel(playableCount: number, isOverview = false) {
  const play = vi.fn().mockResolvedValue(undefined);
  render(<GenreInfoPanelBody
    family={null}
    genreUuid={genreUuid}
    isOverview={isOverview}
    playDetail={GenreCatalogueCountsSchema.parse(counts(0, playableCount))}
    scope="reference"
    getBackendBaseUrl={() => "https://backend.example.com"}
    playback={{ playing: null, play }}
    band={{ node: { id: genreUuid, name: "Detroit Techno", parentId: null, itemCount: playableCount } }}
  />);
  return { play };
}

describe("GenreInfoPanelBody music populations", () => {
  it("offers a Play button per scope with its playable count, in order", () => {
    renderPanel(139);
    const names = screen.getAllByRole("button").map((button) => button.textContent);
    expect(names).toEqual(["Genre0", "Global139", "Regional0", "All139"]);
  });

  it("offers no direct Genre play for an overview", () => {
    renderPanel(139, true);
    const names = screen.getAllByRole("button").map((button) => button.textContent);
    expect(names).toEqual(["Global139", "Regional0", "All139"]);
  });

  it("plays the clicked scope", () => {
    const { play } = renderPanel(139);
    fireEvent.click(screen.getByRole("button", { name: /^All/ }));
    expect(play).toHaveBeenCalledWith({ uuid: genreUuid, name: "Detroit Techno" }, { coverage: "genreAndSubgenres", subgenres: "all" });
    fireEvent.click(screen.getByRole("button", { name: /^Global139/ }));
    expect(play).toHaveBeenLastCalledWith({ uuid: genreUuid, name: "Detroit Techno" }, { coverage: "genreAndSubgenres", subgenres: "global" });
  });

  it("keeps an empty scope visible but disabled", () => {
    renderPanel(139);
    expect(screen.getByRole("button", { name: /^Genre/ })).toBeDisabled();
    expect(screen.getByRole("button", { name: /^Regional/ })).toBeDisabled();
    expect(screen.getByRole("button", { name: /^Global139/ })).toBeEnabled();
  });

  it("disables every Play button for a genre without playable songs", () => {
    renderPanel(0);
    for (const button of screen.getAllByRole("button")) expect(button).toBeDisabled();
  });

  it("explains unavailable counts and retries them, without zero or play buttons", () => {
    const onRetry = vi.fn();
    render(<GenreInfoPanelBody
      family={null}
      genreUuid={genreUuid}
      isOverview={false}
      playDetail={null}
      playUnavailable={{ onRetry }}
      scope="reference"
      getBackendBaseUrl={() => "https://backend.example.com"}
      playback={{ playing: null, play: vi.fn() }}
      band={{ node: { id: genreUuid, name: "Detroit Techno", parentId: null, itemCount: 0 } }}
    />);
    expect(screen.getByText("Play counts unavailable")).toBeInTheDocument();
    expect(screen.queryAllByRole("button", { name: /^(Genre|Global|Regional|All)/ })).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("shows no play actions while the counts load", () => {
    const play = vi.fn();
    render(<GenreInfoPanelBody
      family={null}
      genreUuid={genreUuid}
      isOverview={false}
      playDetail={null}
      scope="reference"
      getBackendBaseUrl={() => "https://backend.example.com"}
      playback={{ playing: null, play }}
      band={{ node: { id: genreUuid, name: "Detroit Techno", parentId: null, itemCount: 0 } }}
    />);
    expect(screen.queryAllByRole("button")).toHaveLength(0);
  });
});
