import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import AdminError from "./error";

vi.mock("@sentry/nextjs", () => ({ captureException: vi.fn() }));

describe("AdminError", () => {
  afterEach(() => {
    cleanup();
  });

  it("shows an inline error whose Retry re-renders the segment", () => {
    const retry = vi.fn();
    render(<AdminError error={new Error("boom")} retry={retry} />);

    expect(screen.getByRole("alert")).toHaveTextContent("This admin page could not be loaded.");
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(retry).toHaveBeenCalledTimes(1);
  });
});
