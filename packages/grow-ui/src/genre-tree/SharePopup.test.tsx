import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import SharePopup from "./SharePopup";
import type { GenreTreeShareTarget } from "./share";

const target: GenreTreeShareTarget = { kind: "artist", uuid: "a1", name: "Artist", scope: "reference" };

function setClipboard(clipboard: { writeText: (text: string) => Promise<void> } | undefined) {
  Object.defineProperty(navigator, "clipboard", { value: clipboard, configurable: true });
}

function renderPopup() {
  render(<SharePopup target={target} url="/share/a1" onClose={vi.fn()} />);
  return screen.getByRole("button", { name: "Copy link" });
}

describe("SharePopup copy link", () => {
  afterEach(() => {
    Reflect.deleteProperty(navigator, "clipboard");
    Reflect.deleteProperty(document, "execCommand");
  });

  it("shows the confirmation when the Clipboard API resolves", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    setClipboard({ writeText });
    fireEvent.click(renderPopup());

    expect(await screen.findByText("Link copied")).toBeInTheDocument();
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining("/share/a1"));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("shows the failure message when the Clipboard API rejects", async () => {
    setClipboard({ writeText: vi.fn().mockRejectedValue(new DOMException("denied", "NotAllowedError")) });
    fireEvent.click(renderPopup());

    expect(await screen.findByRole("alert")).toHaveTextContent("Could not copy the link.");
    expect(screen.queryByText("Link copied")).not.toBeInTheDocument();
  });

  it("shows the failure message without falling back to execCommand when the Clipboard API is missing", async () => {
    setClipboard(undefined);
    const execCommand = vi.fn().mockReturnValue(true);
    Object.defineProperty(document, "execCommand", { value: execCommand, configurable: true });
    fireEvent.click(renderPopup());

    expect(await screen.findByRole("alert")).toHaveTextContent("Could not copy the link.");
    expect(execCommand).not.toHaveBeenCalled();
  });
});
