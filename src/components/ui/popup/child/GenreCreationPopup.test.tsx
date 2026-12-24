"use client";

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { toast } from "sonner";
import { ClientError, ErrorCode } from "@behindthemusictree/grow-core/transport";
import { makeGenreUuid } from "@behindthemusictree/grow-core/genre-tree/testing";
import GenreCreationPopup from "./GenreCreationPopup";

type CreateState = {
  mutate: ReturnType<typeof vi.fn>;
  formErrors: { field: string; message: string }[];
  isPending?: boolean;
  data?: { itemId: string; name: string; parent: string };
};
type CancelState = { mutate: ReturnType<typeof vi.fn>; isPending?: boolean; error?: Error };

let create: CreateState;
let cancel: CancelState;

vi.mock("sonner", () => ({ toast: { success: vi.fn() } }));
vi.mock("@lib/site-urls", () => ({ getGrowBackendBaseUrl: () => "/api/grow-proxy" }));
vi.mock("@behindthemusictree/grow-core/genre-tree", () => ({
  useCreateGenre: () => create,
  useCancelGenreCreation: () => cancel,
}));

const parent = { uuid: makeGenreUuid("00000000-0000-0000-0000-000000000000"), name: "Rock" };
const created = { itemId: "LOCAL:jazz", name: "Jazz", parent: parent.uuid };

describe("GenreCreationPopup", () => {
  beforeEach(() => {
    create = { mutate: vi.fn(), formErrors: [] };
    cancel = { mutate: vi.fn() };
  });
  afterEach(cleanup);

  it("creates the genre under its parent when Save is clicked", () => {
    const onClose = vi.fn();
    render(<GenreCreationPopup onClose={onClose} parent={parent} />);

    const [parentInput, nameInput] = screen.getAllByRole("textbox");
    expect(parentInput).toHaveValue("Rock");
    fireEvent.change(nameInput, { target: { value: "Jazz" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(create.mutate).toHaveBeenCalledWith({ name: "Jazz", parent: parent.uuid });
    expect(onClose).not.toHaveBeenCalled();
  });

  it("renders the form errors", () => {
    create.formErrors = [{ field: "name", message: "An object this name already exists" }];
    render(<GenreCreationPopup onClose={vi.fn()} parent={parent} />);

    expect(screen.getByText("An object this name already exists")).toBeInTheDocument();
  });

  it("cannot be cancelled while saving", () => {
    create.isPending = true;
    render(<GenreCreationPopup onClose={vi.fn()} parent={parent} />);

    expect(screen.queryByRole("button", { name: "Cancel" })).not.toBeInTheDocument();
  });

  it("confirms that the genre appears after the next import", () => {
    create.data = created;
    render(<GenreCreationPopup onClose={vi.fn()} parent={parent} />);

    expect(screen.getByText('"Jazz" will appear under Rock after the next graph import.')).toBeInTheDocument();
  });

  it("cancels the creation, then closes and says so", () => {
    create.data = created;
    const onClose = vi.fn();
    render(<GenreCreationPopup onClose={onClose} parent={parent} />);

    fireEvent.click(screen.getByRole("button", { name: "Cancel creation" }));
    const [variables, { onSuccess }] = cancel.mutate.mock.calls[0];
    expect(variables).toEqual({ itemId: "LOCAL:jazz" });
    onSuccess();

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(toast.success).toHaveBeenCalledWith('Creation of "Jazz" cancelled');
  });

  it("does not reuse the Save button for the cancel action, so a second Enter cannot cancel", () => {
    const { rerender } = render(<GenreCreationPopup onClose={vi.fn()} parent={parent} />);
    const save = screen.getByRole("button", { name: "Save" });

    create.data = created;
    rerender(<GenreCreationPopup onClose={vi.fn()} parent={parent} />);

    expect(screen.getByRole("button", { name: "Cancel creation" })).not.toBe(save);
  });

  it("shows why a cancellation was refused", () => {
    create.data = created;
    cancel.error = new ClientError(ErrorCode.CLIENT_CONFLICT, "Already imported");
    render(<GenreCreationPopup onClose={vi.fn()} parent={parent} />);

    expect(screen.getByRole("alert")).toHaveTextContent("Already imported");
  });
});
