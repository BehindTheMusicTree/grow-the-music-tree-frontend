import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { SizeMetricToggle } from "./SizeMetricToggle";

describe("SizeMetricToggle", () => {
  it("keeps both options named while a size change is pending", () => {
    render(<SizeMetricToggle value="views" onChange={vi.fn()} pending />);

    expect(screen.getByRole("button", { name: "Size by songs" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Size by views" })).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Updating node sizes");
  });

  it("shows no status when no size change is pending", () => {
    render(<SizeMetricToggle value="songs" onChange={vi.fn()} />);

    expect(screen.queryByRole("status")).toBeNull();
  });

  it("reports the picked metric", () => {
    const onChange = vi.fn();
    render(<SizeMetricToggle value="songs" onChange={onChange} />);

    fireEvent.click(screen.getByRole("button", { name: "Size by views" }));

    expect(onChange).toHaveBeenCalledWith("views");
  });
});
