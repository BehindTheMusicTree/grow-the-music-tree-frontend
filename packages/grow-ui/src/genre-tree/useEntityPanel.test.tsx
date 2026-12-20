import { renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { useEntityPanel } from "./useEntityPanel";

describe("useEntityPanel", () => {
  it("refuses an invalid scope before any song or artist request", () => {
    const options = { scope: "invalid", getBackendBaseUrl: () => "/api" } as never as Parameters<typeof useEntityPanel>[0];

    expect(() => renderHook(() => useEntityPanel(options))).toThrow(/reference scope/);
  });
});
