"use client";

import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { ErrorCode } from "@behindthemusictree/grow-core/transport";
import NetworkErrorPopup from "./NetworkErrorPopup";

describe("NetworkErrorPopup", () => {
  afterEach(() => {
    cleanup();
  });

  it("renders the offline message when the browser is offline", () => {
    render(<NetworkErrorPopup errorCode={ErrorCode.NETWORK_OFFLINE} />);

    expect(screen.getByText(/not connected to the internet/i)).toBeInTheDocument();
  });

  it("renders the server-unreachable message for other network failures", () => {
    render(<NetworkErrorPopup errorCode={ErrorCode.NETWORK_FAILED_TO_FETCH} />);

    expect(screen.getByText(/couldn't reach the server/i)).toBeInTheDocument();
    expect(screen.queryByText(/not connected to the internet/i)).not.toBeInTheDocument();
  });

  it("is not dismissable without onClose", () => {
    render(<NetworkErrorPopup errorCode={ErrorCode.NETWORK_OFFLINE} />);

    expect(screen.queryByLabelText("Close popup")).not.toBeInTheDocument();
  });

  it("closes through the close button, the OK button and Escape when onClose is given", () => {
    const onClose = vi.fn();
    render(<NetworkErrorPopup errorCode={ErrorCode.NETWORK_OFFLINE} onClose={onClose} />);

    fireEvent.click(screen.getByLabelText("Close popup"));
    fireEvent.click(screen.getByRole("button", { name: "OK" }));
    fireEvent.keyDown(document, { key: "Escape" });

    expect(onClose).toHaveBeenCalledTimes(3);
  });
});
