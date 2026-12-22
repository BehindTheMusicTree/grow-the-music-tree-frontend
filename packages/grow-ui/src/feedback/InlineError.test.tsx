"use client";

import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import InlineError from "./InlineError";

describe("InlineError", () => {
  afterEach(() => {
    cleanup();
  });

  it("renders the message as an alert with a Retry button", () => {
    render(<InlineError message="Could not load." onRetry={vi.fn()} />);

    expect(screen.getByRole("alert")).toHaveTextContent("Could not load.");
    expect(screen.getByRole("button", { name: "Retry" })).toBeEnabled();
  });

  it("calls onRetry when Retry is clicked", () => {
    const onRetry = vi.fn();
    render(<InlineError message="Could not load." onRetry={onRetry} />);

    fireEvent.click(screen.getByRole("button", { name: "Retry" }));

    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("disables Retry while retrying", () => {
    render(<InlineError message="Could not load." onRetry={vi.fn()} retrying />);

    expect(screen.getByRole("button", { name: "Retry" })).toBeDisabled();
    expect(screen.getByRole("alert")).toHaveAttribute("aria-busy", "true");
  });
});
