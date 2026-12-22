import { describe, it, expect, afterEach } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import { markBackendReachable, markBackendUnreachable } from "@behindthemusictree/grow-core/transport";
import OfflineBanner from "./OfflineBanner";

afterEach(() => {
  cleanup();
  markBackendReachable();
});

describe("OfflineBanner", () => {
  it("renders nothing while the backend is reachable", () => {
    render(<OfflineBanner />);

    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("shows a status while the backend is unreachable and clears it when the backend answers again", () => {
    markBackendUnreachable();
    render(<OfflineBanner />);

    expect(screen.getByRole("status")).toHaveTextContent("Can't reach the server");

    act(() => markBackendReachable());

    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });
});
