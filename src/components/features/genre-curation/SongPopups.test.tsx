import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { MoveSongsPopup } from "./SongPopups";

const mutateMock = vi.fn();
const pickerSpy = vi.fn();

vi.mock("@hooks/curation/useAssignSongGenre", () => ({
  useAssignSongGenre: () => ({ mutate: (...args: unknown[]) => mutateMock(...args), isPending: false }),
}));
vi.mock("@components/features/curation/GenrePicker", () => ({
  default: (props: { label: string; warnUmbrellas?: boolean; onChange: (id: string, name: string, uuid: string) => void }) => {
    pickerSpy(props);
    return (
      <button type="button" onClick={() => props.onChange("Q2", "Rock", "g-umb")}>
        {props.label}
      </button>
    );
  },
}));

describe("MoveSongsPopup", () => {
  it("asks the picker to warn about umbrellas, and moves the songs to the umbrella picked", () => {
    render(<MoveSongsPopup songs={["s1"]} onClose={vi.fn()} />);

    expect(pickerSpy).toHaveBeenCalledWith(expect.objectContaining({ warnUmbrellas: true }));
    fireEvent.click(screen.getByRole("button", { name: "Target genre" }));
    fireEvent.click(screen.getByRole("button", { name: "Move" }));

    expect(mutateMock).toHaveBeenCalledWith({ songs: ["s1"], genre: "g-umb" }, expect.anything());
  });
});
