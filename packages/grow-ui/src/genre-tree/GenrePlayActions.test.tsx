import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { DetailPanel } from "@behindthemusictree/ui";
import GenrePlayActions, { type GenrePlayDetail } from "./GenrePlayActions";
import type { GenreSelectionPlayback } from "./playlist-tree/useGenreSelectionPlayback";

const { setIsPlayingMock, state } = vi.hoisted(() => ({
  setIsPlayingMock: vi.fn(),
  state: { isPlaying: false },
}));

vi.mock("../../../grow-core/src/player/PlayerContext", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  usePlayer: () => ({ isPlaying: state.isPlaying, setIsPlaying: setIsPlayingMock }),
}));

const globalGenre = { uuid: "g1", name: "Global genre" };
const globalDetail = {
  genreOnlyTracksCount: 1,
  genreAndSubgenresTracksCount: { all: 10, global: 6, regional: 4 },
} as unknown as GenrePlayDetail;

const regionalGenre = { uuid: "g2", name: "Regional genre" };
const regionalDetail = {
  genreOnlyTracksCount: 0,
  genreAndSubgenresTracksCount: { all: 5 },
} as unknown as GenrePlayDetail;

function makePlayback(playing: GenreSelectionPlayback["playing"] = null) {
  return { playing, play: vi.fn(() => Promise.resolve()) } satisfies GenreSelectionPlayback;
}

describe("GenrePlayActions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.isPlaying = false;
  });

  it("offers Genre and three scoped buttons for a global genre", () => {
    render(<GenrePlayActions genre={globalGenre} detail={globalDetail} isOverview={false} playback={makePlayback()} />);

    expect(screen.getAllByRole("button").map((button) => button.textContent)).toEqual([
      "Genre1",
      "Global6",
      "Regional4",
      "All10",
    ]);
  });

  it("offers Genre and All for a regional genre and disables an empty Genre", () => {
    render(<GenrePlayActions genre={regionalGenre} detail={regionalDetail} isOverview={false} playback={makePlayback()} />);

    expect(screen.getAllByRole("button").map((button) => button.textContent)).toEqual(["Genre0", "All5"]);
    expect(screen.getByRole("button", { name: /Genre/ })).toBeDisabled();
    expect(screen.getByRole("button", { name: /All/ })).toBeEnabled();
  });

  const panelActions = () => (
    <DetailPanel title="Global genre" onClose={vi.fn()}>
      <div data-testid="actions">
        <GenrePlayActions genre={globalGenre} detail={globalDetail} isOverview={false} playback={makePlayback()} />
      </div>
    </DetailPanel>
  );
  const actionTexts = () => within(screen.getByTestId("actions")).getAllByRole("button").map((button) => button.textContent);

  it("leaves the song count out of the play buttons in a sheet host", async () => {
    render(<div data-sheet-viewport="">{panelActions()}</div>);

    expect(await screen.findByRole("button", { name: "Global 6" })).toHaveTextContent(/^Global$/);
    expect(actionTexts()).toEqual(["Genre", "Global", "Regional", "All"]);
  });

  it("leaves the song count out of the play buttons below md", () => {
    const original = window.matchMedia;
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: true,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
    try {
      render(panelActions());

      expect(actionTexts()).toEqual(["Genre", "Global", "Regional", "All"]);
      expect(screen.getByRole("button", { name: "Global 6" })).toBeEnabled();
    } finally {
      window.matchMedia = original;
    }
  });

  it("offers only All for a regional overview", () => {
    render(<GenrePlayActions genre={regionalGenre} detail={regionalDetail} isOverview={true} playback={makePlayback()} />);

    expect(screen.getAllByRole("button").map((button) => button.textContent)).toEqual(["All5"]);
  });

  it("plays the chosen scope", () => {
    const playback = makePlayback();
    render(<GenrePlayActions genre={globalGenre} detail={globalDetail} isOverview={false} playback={playback} />);

    fireEvent.click(screen.getByRole("button", { name: /^Regional/ }));

    expect(playback.play).toHaveBeenCalledWith(globalGenre, { coverage: "genreAndSubgenres", subgenres: "regional" });
  });

  it("turns the current scope into Pause and toggles playback", () => {
    state.isPlaying = true;
    const playback = makePlayback({ uuid: "g1", selectionKey: "genreAndSubgenres,global" });
    render(<GenrePlayActions genre={globalGenre} detail={globalDetail} isOverview={false} playback={playback} />);

    fireEvent.click(screen.getByRole("button", { name: /Pause/ }));

    expect(setIsPlayingMock).toHaveBeenCalledWith(false);
    expect(playback.play).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: /^Regional/ })).toBeEnabled();
  });

  describe("placement", () => {
    it("header offers only the genre-only play, as an icon", () => {
      render(<GenrePlayActions genre={globalGenre} detail={globalDetail} isOverview={false} playback={makePlayback()} placement="header" />);

      expect(screen.getAllByRole("button")).toHaveLength(1);
      expect(screen.getByRole("button", { name: "Play genre only" })).toBeEnabled();
    });

    it("remaining leaves the genre-only play out of the band", () => {
      render(<GenrePlayActions genre={globalGenre} detail={globalDetail} isOverview={false} playback={makePlayback()} placement="remaining" />);

      expect(screen.getAllByRole("button").map((button) => button.textContent)).toEqual(["Global6", "Regional4", "All10"]);
    });

    it("header plays the genre only, and pauses it while it plays", () => {
      const playback = makePlayback();
      const { unmount } = render(<GenrePlayActions genre={globalGenre} detail={globalDetail} isOverview={false} playback={playback} placement="header" />);
      fireEvent.click(screen.getByRole("button", { name: "Play genre only" }));
      expect(playback.play).toHaveBeenCalledWith(globalGenre, { coverage: "genreOnly" });
      unmount();

      state.isPlaying = true;
      const playing = makePlayback({ uuid: "g1", selectionKey: "" });
      render(<GenrePlayActions genre={globalGenre} detail={globalDetail} isOverview={false} playback={playing} placement="header" />);
      fireEvent.click(screen.getByRole("button", { name: "Pause genre only" }));
      expect(setIsPlayingMock).toHaveBeenCalledWith(false);
    });

    it("header disables a genre without playable genre-only songs", () => {
      render(<GenrePlayActions genre={regionalGenre} detail={regionalDetail} isOverview={false} playback={makePlayback()} placement="header" />);

      expect(screen.getByRole("button", { name: "Play genre only" })).toBeDisabled();
    });

    it("header offers nothing for an overview, which has no genre-only songs", () => {
      render(<GenrePlayActions genre={globalGenre} detail={globalDetail} isOverview={true} playback={makePlayback()} placement="header" />);

      expect(screen.queryAllByRole("button")).toHaveLength(0);
    });

    it("header offers nothing for a detail without catalogue counts", () => {
      render(<GenrePlayActions genre={globalGenre} detail={{ tracksCount: 3 }} isOverview={false} playback={makePlayback()} placement="header" />);

      expect(screen.queryAllByRole("button")).toHaveLength(0);
    });
  });
});
