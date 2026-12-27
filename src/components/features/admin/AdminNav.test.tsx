import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import AdminNav from "./AdminNav";

let pathname = "/admin/curation/global_parent_additions";
vi.mock("next/navigation", () => ({ usePathname: () => pathname }));

describe("AdminNav", () => {
  afterEach(cleanup);

  it("marks the section of the current page", () => {
    render(<AdminNav />);

    expect(screen.getByRole("link", { name: "Curation" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "Root review" })).not.toHaveAttribute("aria-current");
    expect(screen.getByRole("link", { name: "History" })).not.toHaveAttribute("aria-current");
  });

  it("links to the imports page", () => {
    pathname = "/admin/imports";
    render(<AdminNav />);

    expect(screen.getByRole("link", { name: "Imports" })).toHaveAttribute("href", "/admin/imports");
    expect(screen.getByRole("link", { name: "Imports" })).toHaveAttribute("aria-current", "page");
  });

  it("marks only the most specific section", () => {
    pathname = "/admin/curation/history";
    render(<AdminNav />);

    expect(screen.getAllByRole("link", { current: "page" }).map((link) => link.textContent)).toEqual(["History"]);
  });

  it("marks source differences, not curation", () => {
    pathname = "/admin/curation/source-differences";
    render(<AdminNav />);

    expect(screen.getAllByRole("link", { current: "page" }).map((link) => link.textContent)).toEqual([
      "Source differences",
    ]);
  });
});
