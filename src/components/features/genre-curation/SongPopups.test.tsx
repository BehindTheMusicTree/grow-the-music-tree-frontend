import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { MoveSongsPopup } from "./SongPopups";

const mutateMock = vi.fn();
const pickerSpy = vi.fn();
const write = vi.hoisted(() => ({ isPending: false }));

vi.mock("@hooks/curation/useAssignSongGenre", () => ({
  useAssignSongGenre: () => ({ mutate: (...args: unknown[]) => mutateMock(...args), isPending: write.isPending }),
}));
vi.mock("@components/features/curation/GenrePicker", () => ({
  default: (props: {
    label: string;
    warnUmbrellas?: boolean;
    onChange: (id: string, name: string, uuid: string) => void;
  }) => {
    pickerSpy(props);
    return (
      <button type="button" onClick={() => props.onChange("Q2", "Rock", "g-umb")}>
        {props.label}
      </button>
    );
  },
}));

describe("MoveSongsPopup", () => {
  afterEach(cleanup);

  it("marks Move as busy, ignores a click, and hides Cancel and ignores close while the write is pending", () => {
    write.isPending = true;
    const onClose = vi.fn();
    render(<MoveSongsPopup songs={["s1"]} onClose={onClose} />);

    const move = screen.getByRole("button", { name: "Move" });
    expect(move).toHaveAttribute("aria-busy", "true");
    fireEvent.click(move);
    expect(mutateMock).not.toHaveBeenCalled();

    expect(screen.queryByRole("button", { name: "Cancel" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Close popup" })).not.toBeInTheDocument();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).not.toHaveBeenCalled();
    write.isPending = false;
  });

  it("asks the picker to warn about umbrellas, and moves the songs to the umbrella picked", () => {
    render(<MoveSongsPopup songs={["s1"]} onClose={vi.fn()} />);

    expect(pickerSpy).toHaveBeenCalledWith(expect.objectContaining({ warnUmbrellas: true }));
    fireEvent.click(screen.getByRole("button", { name: "Target genre" }));
    fireEvent.click(screen.getByRole("button", { name: "Move" }));

    expect(mutateMock).toHaveBeenCalledWith({ songs: ["s1"], genre: "g-umb" }, expect.anything());
  });
});
