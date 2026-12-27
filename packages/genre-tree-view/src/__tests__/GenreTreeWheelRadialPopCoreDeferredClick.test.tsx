import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { GenreTreeWheelRadialPopCore } from "../GenreTreeWheelRadialPopCore";
import { CENTER_NODE_NAME, DOUBLE_CLICK_DELAY_MS } from "../constants";
import type { GenreTreeNode } from "../types";

// Deliberately no defer-click mock: the real timer runs the click after dispatch returns, as it does
// in a browser. The synchronous mock in GenreTreeWheelRadialPopCore.test.tsx hides that timing.

const NODES: GenreTreeNode[] = [
  { id: "pop", parentId: null, name: CENTER_NODE_NAME, itemCount: 10 },
  { id: "root-w", parentId: null, name: "World", itemCount: 4 },
  { id: "w-a", parentId: "root-w", name: "Celtic", itemCount: 2 },
  { id: "root-b", parentId: null, name: "Electronic", itemCount: 3 },
  { id: "b-child", parentId: "root-b", name: "Techno", itemCount: 1 },
];

afterEach(cleanup);

describe("GenreTreeWheelRadialPopCore deferred click on a centered label", () => {
  it("selects the root once the deferred click runs", async () => {
    const onNodeClick = vi.fn();
    const { container } = render(
      <GenreTreeWheelRadialPopCore
        nodes={NODES}
        collapsibleRootId="root-w"
        collapsibleRootCollapsed={false}
        onNodeClick={onNodeClick}
      />,
    );
    const label = Array.from(container.querySelectorAll(".gtv-root-label text")).find((el) => el.textContent === "World")!;
    fireEvent.click(label);
    await waitFor(() => expect(container.querySelector(".gtv-node--dimmed")).not.toBeNull());
    expect(onNodeClick).toHaveBeenCalledWith(expect.objectContaining({ id: "root-w" }), expect.anything());
  });

  it("ignores the deferred click when the consumer removed the root during the double-click window", async () => {
    const onNodeClick = vi.fn();
    const props = { collapsibleRootId: "root-w", collapsibleRootCollapsed: false, onNodeClick };
    const { container, rerender } = render(<GenreTreeWheelRadialPopCore nodes={NODES} {...props} />);
    const label = Array.from(container.querySelectorAll(".gtv-root-label text")).find((el) => el.textContent === "World")!;
    fireEvent.click(label);
    rerender(
      <GenreTreeWheelRadialPopCore nodes={NODES.filter((node) => node.id !== "root-w" && node.id !== "w-a")} {...props} />,
    );
    await new Promise((resolve) => setTimeout(resolve, DOUBLE_CLICK_DELAY_MS + 50));
    expect(onNodeClick).not.toHaveBeenCalled();
  });

  it("ignores the deferred chip click when the consumer removed the root during the double-click window", async () => {
    const onNodeClick = vi.fn();
    const props = { collapsibleRootId: "root-w", onNodeClick };
    const { container, rerender } = render(<GenreTreeWheelRadialPopCore nodes={NODES} {...props} />);
    const chip = container.querySelector<HTMLElement>('[aria-label="World"]')!;
    fireEvent.click(chip);
    rerender(
      <GenreTreeWheelRadialPopCore nodes={NODES.filter((node) => node.id !== "root-w" && node.id !== "w-a")} {...props} />,
    );
    await new Promise((resolve) => setTimeout(resolve, DOUBLE_CLICK_DELAY_MS + 50));
    expect(onNodeClick).not.toHaveBeenCalled();
  });
});
