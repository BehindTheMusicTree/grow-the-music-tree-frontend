import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { AccountHost, DefaultAccountSlot } from "./AccountHost";
import { SearchAccountAction } from "./SearchAccountAction";

vi.mock("next-auth/react", () => ({
  useSession: () => ({ data: { user: { email: "admin@example.com" } }, status: "authenticated" }),
  signIn: vi.fn(),
  signOut: vi.fn(),
}));

let narrow = false;

beforeEach(() => {
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    value: (query: string) => ({
      matches: narrow && query === "(max-width: 767px)",
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }),
  });
});

afterEach(() => {
  cleanup();
  narrow = false;
});

function Harness({ showSearch }: { showSearch: boolean }) {
  return (
    <AccountHost>
      <DefaultAccountSlot className="corner" />
      {showSearch && <SearchAccountAction />}
    </AccountHost>
  );
}

describe("AccountHost", () => {
  it("keeps the open menu when the search slot mounts on a narrow viewport", () => {
    narrow = true;
    const { rerender } = render(<Harness showSearch={false} />);
    fireEvent.click(screen.getByRole("button", { name: "Account" }));
    expect(screen.getByRole("menu")).toBeInTheDocument();

    rerender(<Harness showSearch />);

    expect(screen.getAllByRole("button", { name: "Account" })).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Account" }).closest("[data-search-account]")).not.toBeNull();
    expect(screen.getByRole("menu")).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: "Sign out" })).toBeInTheDocument();
  });

  it("keeps keyboard focus on the trigger when the container moves to the search slot", () => {
    narrow = true;
    const { rerender } = render(<Harness showSearch={false} />);
    const trigger = screen.getByRole("button", { name: "Account" });
    trigger.focus();

    rerender(<Harness showSearch />);

    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Account" }));
  });

  it("keeps the account trigger in the corner on a wide viewport while search is mounted", () => {
    const { rerender } = render(<Harness showSearch={false} />);
    rerender(<Harness showSearch />);

    expect(screen.getByRole("button", { name: "Account" }).closest("[data-search-account]")).toBeNull();
  });

  it("returns the trigger to the corner when the search slot unmounts", () => {
    narrow = true;
    const { rerender } = render(<Harness showSearch />);
    expect(screen.getByRole("button", { name: "Account" }).closest("[data-search-account]")).not.toBeNull();

    rerender(<Harness showSearch={false} />);

    expect(screen.getByRole("button", { name: "Account" }).closest("[data-search-account]")).toBeNull();
  });
});
