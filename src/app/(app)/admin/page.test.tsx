import { describe, it, expect, afterEach, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import AdminPage from "./page";

const authMock = vi.fn(async (): Promise<{ user: { email: string } } | null> => null);

vi.mock("@lib/auth", () => ({ auth: () => authMock(), signIn: vi.fn(), signOut: vi.fn() }));
vi.mock("@lib/genre-unaccepted-roots", () => ({ fetchUnacceptedRoots: async () => [] }));
vi.mock("@behindthemusictree/ui", async (orig) => ({ ...(await orig<typeof import("@behindthemusictree/ui")>()), Page: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));

describe("AdminPage signed out", () => {
  afterEach(cleanup);

  it("explains an AccessDenied sign-in", async () => {
    render(await AdminPage({ searchParams: Promise.resolve({ error: "AccessDenied" }) }));

    expect(screen.getByRole("alert")).toHaveTextContent("Only admin accounts can");
  });

  it("shows no alert without an error", async () => {
    render(await AdminPage({ searchParams: Promise.resolve({}) }));

    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});

describe("AdminPage", () => {
  afterEach(cleanup);

  it.each([
    ["signed in", { user: { email: "admin@example.test" } }, "Sign out and sign in again"],
    ["signed out", null, "Please sign in again"],
  ])("explains a session the API rejected when %s", async (_, session, message) => {
    authMock.mockResolvedValueOnce(session);

    render(await AdminPage({ searchParams: Promise.resolve({ error: "SessionRejected" }) }));

    expect(screen.getByRole("alert")).toHaveTextContent(message);
  });
});
