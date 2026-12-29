import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";

import { buildGenreClassification, type GenreSelectionNode } from "@behindthemusictree/grow-core/genre-tree";
import { makeGenreUuid } from "@behindthemusictree/grow-core/genre-tree/testing";

const { useUpdateGenreMock, mutateMock } = vi.hoisted(() => ({ useUpdateGenreMock: vi.fn(), mutateMock: vi.fn() }));

vi.mock("@behindthemusictree/grow-core/genre-tree", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@behindthemusictree/grow-core/genre-tree")>()),
  useUpdateGenre: (...args: unknown[]) => useUpdateGenreMock(...args),
}));

import ChangeParentPopup from "./ChangeParentPopup";

const ROCK = makeGenreUuid("rock");
const JAZZ = makeGenreUuid("jazz");
const BLUES = makeGenreUuid("blues");
const SOUL = makeGenreUuid("soul");

const makeGenre = (uuid: string, name: string, rootUuid: string = uuid): GenreSelectionNode => ({
  uuid, name, treeName: "global", displayParentId: null, rootId: null, classificationRootId: rootUuid,
  scene: null, isUnacceptedRoot: false, tmtId: null, side: null, isUmbrella: false, wikidataId: null, viewsCount: 0,
});

const rock = makeGenre(ROCK, "Rock");
const jazz = makeGenre(JAZZ, "Jazz", ROCK);
const blues = makeGenre(BLUES, "Blues");
const soul = makeGenre(SOUL, "Soul");
const edge = (parentId: string, childId: string, type = "classification") => ({ parentId, childId, type });
const classification = buildGenreClassification([rock, jazz, blues, soul], [edge(ROCK, JAZZ)]);
const getBackendBaseUrl = () => "https://b.example.com";

const mockMutation = (overrides: Partial<{ isPending: boolean; formErrors: { field: string; message: string }[] }> = {}) =>
  useUpdateGenreMock.mockReturnValue({ mutate: mutateMock, isPending: false, formErrors: [], ...overrides });

const renderPopup = (overrides: Partial<React.ComponentProps<typeof ChangeParentPopup>> = {}) => {
  const onClose = vi.fn();
  render(
    <ChangeParentPopup
      node={jazz}
      classification={classification}
      scope="reference"
      getBackendBaseUrl={getBackendBaseUrl}
      onClose={onClose}
      {...overrides}
    />,
  );
  return { onClose };
};

describe("ChangeParentPopup", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockMutation();
  });

  it("shows the current parent", () => {
    renderPopup();
    expect(screen.getByText(/Current parent: Rock\. The tree changes after the next graph import\./)).toBeInTheDocument();
    expect(screen.getByText(/To cancel a pending move, pick Rock again\./)).toBeInTheDocument();
  });

  it("shows none when the genre has no parent", () => {
    renderPopup({ node: rock });
    expect(screen.getByText(/Current parent: none\./)).toBeInTheDocument();
    expect(screen.queryByText(/To cancel a pending move/)).not.toBeInTheDocument();
  });

  it("closes on Escape and Cancel, ignoring other keys", () => {
    const { onClose } = renderPopup();

    fireEvent.keyDown(window, { key: "Enter" });
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onClose).toHaveBeenCalledTimes(2);
    expect(mutateMock).not.toHaveBeenCalled();
  });

  it("offers only valid parents in the search", () => {
    renderPopup();

    fireEvent.change(screen.getByPlaceholderText("Search a new parent…"), { target: { value: "o" } });
    const dialog = screen.getByRole("dialog");

    expect(within(dialog).getByRole("option", { name: "Soul" })).toBeInTheDocument();
    expect(within(dialog).getByRole("option", { name: "Rock" })).toBeInTheDocument();
    expect(within(dialog).queryByRole("option", { name: "Jazz" })).not.toBeInTheDocument();
  });

  it("resubmits the published parent to cancel a pending move", () => {
    renderPopup();

    fireEvent.change(screen.getByPlaceholderText("Search a new parent…"), { target: { value: "Ro" } });
    fireEvent.mouseDown(within(screen.getByRole("dialog")).getByRole("option", { name: "Rock" }));

    expect(mutateMock).toHaveBeenCalledWith({ uuid: JAZZ, data: { parent: ROCK } }, { onSuccess: expect.any(Function) });
  });

  it("moves the genre under the picked parent and closes on success", () => {
    const { onClose } = renderPopup();

    fireEvent.change(screen.getByPlaceholderText("Search a new parent…"), { target: { value: "Bl" } });
    fireEvent.mouseDown(within(screen.getByRole("dialog")).getByRole("option", { name: "Blues" }));

    expect(useUpdateGenreMock).toHaveBeenCalledWith("reference", getBackendBaseUrl);
    expect(mutateMock).toHaveBeenCalledWith(
      { uuid: JAZZ, data: { parent: BLUES } },
      { onSuccess: expect.any(Function) },
    );
    mutateMock.mock.calls[0][1].onSuccess();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  describe("onParentChanged", () => {
    const pickBlues = () => {
      fireEvent.change(screen.getByPlaceholderText("Search a new parent…"), { target: { value: "Bl" } });
      fireEvent.mouseDown(within(screen.getByRole("dialog")).getByRole("option", { name: "Blues" }));
    };

    it("reports genre uuids once the update succeeds", () => {
      const onParentChanged = vi.fn();
      renderPopup({ onParentChanged });
      pickBlues();

      expect(onParentChanged).not.toHaveBeenCalled();
      mutateMock.mock.calls[0][1].onSuccess();

      expect(onParentChanged).toHaveBeenCalledWith({ genre: JAZZ, from: ROCK, to: BLUES });
    });

    it("reports a null origin for a root genre", () => {
      const onParentChanged = vi.fn();
      renderPopup({ node: blues, onParentChanged });
      fireEvent.change(screen.getByPlaceholderText("Search a new parent…"), { target: { value: "So" } });
      fireEvent.mouseDown(within(screen.getByRole("dialog")).getByRole("option", { name: "Soul" }));
      mutateMock.mock.calls[0][1].onSuccess();

      expect(onParentChanged).toHaveBeenCalledWith({ genre: BLUES, from: null, to: SOUL });
    });
  });

  describe("Make root", () => {
    it("is hidden for a root genre", () => {
      renderPopup({ node: blues });
      expect(screen.queryByRole("button", { name: "Make root" })).not.toBeInTheDocument();
    });

    it("asks for confirmation, then sends a null parent and reports to: null", () => {
      const onParentChanged = vi.fn();
      const { onClose } = renderPopup({ onParentChanged });

      fireEvent.click(screen.getByRole("button", { name: "Make root" }));
      expect(screen.getByText(/Jazz and its descendants will no longer be under Rock after the next graph import/)).toBeInTheDocument();
      expect(mutateMock).not.toHaveBeenCalled();

      fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
      expect(mutateMock).toHaveBeenCalledWith(
        { uuid: JAZZ, data: { parent: null } },
        { onSuccess: expect.any(Function) },
      );
      mutateMock.mock.calls[0][1].onSuccess();
      expect(onClose).toHaveBeenCalledTimes(1);
      expect(onParentChanged).toHaveBeenCalledWith({ genre: JAZZ, from: ROCK, to: null });
    });

    it("goes back without mutating", () => {
      renderPopup();
      fireEvent.click(screen.getByRole("button", { name: "Make root" }));
      fireEvent.click(screen.getByRole("button", { name: "Back" }));
      expect(screen.getByRole("button", { name: "Make root" })).toBeInTheDocument();
      expect(mutateMock).not.toHaveBeenCalled();
    });

    it("shows a 400 message in the alert", () => {
      mockMutation({ formErrors: [{ field: "parent", message: "Cannot make root" }] });
      renderPopup();
      expect(screen.getByRole("alert")).toHaveTextContent("Cannot make root");
    });
  });

  it("marks the search busy while the update is pending", () => {
    mockMutation({ isPending: true });
    renderPopup();
    expect(screen.getByRole("dialog").querySelector("[aria-busy='true']")).not.toBeNull();
  });

  it("shows the update's form errors", () => {
    mockMutation({ formErrors: [{ field: "parent", message: "Invalid parent" }] });
    renderPopup();
    expect(screen.getByRole("alert")).toHaveTextContent("Invalid parent");
  });

  it.each([
    ["a genre with several parents", [edge(ROCK, JAZZ), edge(BLUES, JAZZ)], "A genre with several parents cannot be moved."],
    ["a genre that succeeds its parent", [edge(ROCK, JAZZ, "succession")], "A genre that succeeds its parent cannot be moved."],
  ])("explains why %s cannot be moved", (_, edges, reason) => {
    renderPopup({ classification: buildGenreClassification([rock, jazz, blues, soul], edges) });

    expect(screen.getByText(reason)).toBeInTheDocument();
    expect(screen.queryByPlaceholderText("Search a new parent…")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Make root" })).not.toBeInTheDocument();
  });
});
