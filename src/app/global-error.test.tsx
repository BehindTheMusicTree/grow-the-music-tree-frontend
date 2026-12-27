import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import GlobalError from "./global-error";

const captureException = vi.fn();
vi.mock("@sentry/nextjs", () => ({ captureException: (...args: unknown[]) => captureException(...args) }));

afterEach(cleanup);

describe("GlobalError", () => {
  it("reports a browser error but not one the server already reported", () => {
    const error = new Error("boom");
    // <html> cannot be mounted inside the test container.
    vi.spyOn(console, "error").mockImplementation(() => {});
    render(<GlobalError error={error} reset={vi.fn()} />);
    render(<GlobalError error={Object.assign(new Error("redacted"), { digest: "123" })} reset={vi.fn()} />);

    expect(captureException.mock.calls).toEqual([[error]]);
  });
});
