import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { GenreTreeViewSkeleton } from "../GenreTreeViewSkeleton";

describe("GenreTreeViewSkeleton", () => {
  it("renders the Pop/Core wheel skeleton", () => {
    const { container } = render(<GenreTreeViewSkeleton />);

    expect(screen.getByText("Loading genre tree…")).toBeInTheDocument();
    expect(container.querySelector(".gtv-view-skeleton-wheel-wrapper")).not.toBeNull();
  });
});
