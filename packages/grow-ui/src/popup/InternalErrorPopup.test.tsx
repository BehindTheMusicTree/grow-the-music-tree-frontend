"use client";

import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { ErrorCode } from "@behindthemusictree/grow-core/transport";
import InternalErrorPopup from "./InternalErrorPopup";

describe("InternalErrorPopup", () => {
  afterEach(() => {
    cleanup();
  });

  it("renders the error code", () => {
    render(<InternalErrorPopup errorCode={ErrorCode.CLIENT_INTERNAL_ERROR} />);

    expect(screen.getByText(`Error Code: ${ErrorCode.CLIENT_INTERNAL_ERROR}`)).toBeInTheDocument();
  });

  it("renders the given contact email as a mailto link", () => {
    render(<InternalErrorPopup errorCode={ErrorCode.CLIENT_INTERNAL_ERROR} contactEmail="support@example.com" />);

    const link = screen.getByRole("link", { name: "support@example.com" });
    expect(link.getAttribute("href")).toBe("mailto:support@example.com");
  });

  it("is not dismissable without onClose", () => {
    render(<InternalErrorPopup errorCode={ErrorCode.CLIENT_INTERNAL_ERROR} />);

    expect(screen.queryByLabelText("Close popup")).not.toBeInTheDocument();
  });

  it("closes through the close button, the OK button and Escape when onClose is given", () => {
    const onClose = vi.fn();
    render(<InternalErrorPopup errorCode={ErrorCode.CLIENT_INTERNAL_ERROR} onClose={onClose} />);

    fireEvent.click(screen.getByLabelText("Close popup"));
    fireEvent.click(screen.getByRole("button", { name: "OK" }));
    fireEvent.keyDown(document, { key: "Escape" });

    expect(onClose).toHaveBeenCalledTimes(3);
  });
});
