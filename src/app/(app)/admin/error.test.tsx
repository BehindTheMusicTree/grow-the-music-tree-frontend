import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import AdminError from "./error";

const captureException = vi.fn();
vi.mock("@sentry/nextjs", () => ({ captureException: (...args: unknown[]) => captureException(...args) }));

describe("AdminError", () => {
  afterEach(() => {
    cleanup();
    captureException.mockClear();
  });

  it("reports a browser error but not one the server already reported", () => {
    const error = new Error("boom");
    render(<AdminError error={error} retry={vi.fn()} />);
    render(<AdminError error={Object.assign(new Error("redacted"), { digest: "123" })} retry={vi.fn()} />);

    expect(captureException.mock.calls).toEqual([[error]]);
  });

  it("shows an inline error whose Retry re-renders the segment", () => {
    const retry = vi.fn();
    render(<AdminError error={new Error("boom")} retry={retry} />);

    expect(screen.getByRole("alert")).toHaveTextContent("This admin page could not be loaded.");
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(retry).toHaveBeenCalledTimes(1);
  });
});
