import type { ReactNode } from "react";
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import GenreDangerZone from "./GenreDangerZone";
import { makeGenreUuid } from "@behindthemusictree/grow-core/genre-tree/testing";

const openDialog = vi.fn();
const setRoot = vi.fn();

vi.mock("./GenreCurationProvider", () => ({ useGenreCuration: () => ({ openDialog }) }));
vi.mock("@behindthemusictree/grow-core/genre-tree", () => ({ useDeleteGenre: vi.fn() }));
vi.mock("@behindthemusictree/grow-ui/popup", () => ({
  BasePopup: ({ okButtonText, onOk, children }: { okButtonText: string; onOk: () => void; children: ReactNode }) => (
    <div>
      {children}
      <button type="button" onClick={onOk}>
        {okButtonText}
      </button>
    </div>
  ),
}));
vi.mock("@components/features/curation/GenrePicker", () => ({ default: () => null }));
vi.mock("@hooks/curation/useExcludeGenre", () => ({ useExcludeGenre: vi.fn() }));
vi.mock("@hooks/curation/useSetGenreRoot", () => ({
  useSetGenreRoot: () => ({ mutate: setRoot, isPending: false }),
}));
vi.mock("@lib/site-urls", () => ({ getGrowBackendBaseUrl: () => "/api" }));

describe("GenreDangerZone", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("offers to exclude and delete a genre, never to alias it", () => {
    render(<GenreDangerZone genre={{ uuid: makeGenreUuid("g"), name: "Folk" }} />);

    expect(screen.queryByRole("button", { name: "Alias of…" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Exclude…" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Delete" })).toBeInTheDocument();
  });

  it("hides Set as root for a genre without a parent", () => {
    render(<GenreDangerZone genre={{ uuid: makeGenreUuid("g"), name: "Folk" }} />);

    expect(screen.queryByRole("button", { name: "Set as root…" })).not.toBeInTheDocument();
  });

  it("asks for confirmation before setting a genre as root", () => {
    const genre = { uuid: makeGenreUuid("g"), name: "Folk" };
    render(<GenreDangerZone genre={genre} parent={{ uuid: "p", name: "Roots" }} />);

    fireEvent.click(screen.getByRole("button", { name: "Set as root…" }));

    expect(setRoot).not.toHaveBeenCalled();
    const [renderPopup] = openDialog.mock.calls[0];
    render(renderPopup(vi.fn()));
    expect(screen.getByText(/no longer be under Roots after the next graph import\. It then stays a root on every import\./)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Set as root" }));

    expect(setRoot).toHaveBeenCalledWith({ uuid: genre.uuid, name: "Folk" }, expect.any(Object));
  });
});
