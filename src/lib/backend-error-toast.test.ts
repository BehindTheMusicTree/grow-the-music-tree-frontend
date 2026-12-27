import { describe, it, expect, vi } from "vitest";
import { toast } from "sonner";
import { AuthRequired, ErrorCode } from "@behindthemusictree/grow-core/transport";
import { notifyBackendFailure } from "./backend-error-toast";

vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));

describe("notifyBackendFailure", () => {
  it("tells the user to sign in again when the session has expired", () => {
    notifyBackendFailure(new AuthRequired(ErrorCode.BACKEND_UNAUTHORIZED));

    expect(toast.error).toHaveBeenCalledWith("Your session has expired. Sign in again to continue.", {
      id: ErrorCode.BACKEND_UNAUTHORIZED,
    });
  });
});
