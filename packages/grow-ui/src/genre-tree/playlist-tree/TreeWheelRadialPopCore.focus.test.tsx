import { describe, it, expect, vi } from "vitest";
import { render } from "../../test-utils";

vi.mock("@behindthemusictree/grow-core/popup", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  usePopup: () => ({ showPopup: vi.fn(), hidePopup: vi.fn() }),
}));

vi.mock("@behindthemusictree/grow-core/genre-tree", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useTrackList: () => ({ trackList: null, playNewTrackListFromGenreSelection: vi.fn() }),
}));

vi.mock("@behindthemusictree/grow-core/player", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  usePlayer: () => ({ isPlaying: false, setIsPlaying: vi.fn() }),
}));

import GenrePlaylistTreeWheelRadialPopCore, {
  type GenrePlaylistTreeWheelRadialPopCoreProps,
} from "./TreeWheelRadialPopCore";
import type { TrackBase } from "@behindthemusictree/grow-core/genre-tree";

vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);

describe("GenrePlaylistTreeWheelRadialPopCore focus (real genre-tree-view)", () => {
  it("resets an unknown focusNodeId via onFocusNodeChange(null, rejected) without throwing", () => {
    const onFocusNodeChange = vi.fn();
    const nodes = [
      {
        uuid: "gp1",
        name: "Mainstream Pop",
        treeName: "global",
        displayParentId: null,
        rootId: "gp1",
        scene: null,
        isUnacceptedRoot: false,
        tmtId: null,
        side: null,
        isUmbrella: false,
        wikidataId: null,
        viewsCount: 0,
      },
    ] as GenrePlaylistTreeWheelRadialPopCoreProps<TrackBase>["nodes"];

    expect(() =>
      render(
        <GenrePlaylistTreeWheelRadialPopCore
          scope="reference"
          nodes={nodes}
          treeNodes={[{ id: "gp1", parentId: null, genreId: "gp1", name: "Mainstream Pop", itemCount: 0 }]}
          countsByGenreId={new Map()}
          handleGenreCreationAction={vi.fn()}
          handleGenreRenameAction={vi.fn()}
          focusNodeId="unknown-uuid"
          onFocusNodeChange={onFocusNodeChange}
        />,
      ),
    ).not.toThrow();

    expect(onFocusNodeChange).toHaveBeenCalledTimes(1);
    expect(onFocusNodeChange).toHaveBeenCalledWith(null, "rejected");
  });
});
