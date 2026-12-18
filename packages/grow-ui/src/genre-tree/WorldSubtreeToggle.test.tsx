import { useEffect, useState } from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WorldSubtreeToggle } from "./WorldSubtreeToggle";

let frames: Map<number, FrameRequestCallback>;
let nextFrame: number;

function flushFrame() {
  const pending = [...frames.entries()];
  frames.clear();
  act(() => {
    for (const [, callback] of pending) callback(0);
  });
}

beforeEach(() => {
  frames = new Map();
  nextFrame = 1;
  vi.spyOn(window, "requestAnimationFrame").mockImplementation((callback) => {
    const id = nextFrame++;
    frames.set(id, callback);
    return id;
  });
  vi.spyOn(window, "cancelAnimationFrame").mockImplementation((id) => {
    frames.delete(id);
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("WorldSubtreeToggle", () => {
  it("paints the busy state before running the expansion", () => {
    const onToggle = vi.fn();
    render(<WorldSubtreeToggle expanded={false} onToggle={onToggle} />);

    fireEvent.click(screen.getByRole("button", { name: "World subtree" }));
    expect(screen.getByRole("status")).toHaveTextContent("Updating World subtree…");
    expect(onToggle).not.toHaveBeenCalled();

    flushFrame();
    expect(onToggle).not.toHaveBeenCalled();
    flushFrame();
    expect(onToggle).toHaveBeenCalledTimes(1);
  });

  it("finishes the wheel's passive draw before the expansion frame returns", () => {
    const draw = vi.fn();
    function Wheel() {
      const [expanded, setExpanded] = useState(false);
      useEffect(() => {
        if (expanded) draw();
      }, [expanded]);
      return <WorldSubtreeToggle expanded={expanded} onToggle={() => setExpanded(true)} />;
    }

    render(<Wheel />);
    fireEvent.click(screen.getByRole("button", { name: "World subtree" }));
    flushFrame();
    expect(draw).not.toHaveBeenCalled();
    act(() => {
      for (const callback of [...frames.values()]) callback(0);
      // Checking after act would also pass if React deferred the draw until after paint.
      expect(draw).toHaveBeenCalledTimes(1);
    });
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("clears the busy state when the expansion throws", () => {
    const onToggle = vi.fn(() => {
      throw new Error("boom");
    });
    render(<WorldSubtreeToggle expanded={false} onToggle={onToggle} />);
    fireEvent.click(screen.getByRole("button", { name: "World subtree" }));
    flushFrame();

    expect(() => flushFrame()).toThrow("boom");
    act(() => undefined);
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("ignores repeated activation while opening", () => {
    const onToggle = vi.fn();
    render(<WorldSubtreeToggle expanded={false} onToggle={onToggle} />);

    fireEvent.click(screen.getByRole("button", { name: "World subtree" }));
    fireEvent.click(screen.getByRole("button", { name: "World subtree" }));
    flushFrame();
    flushFrame();
    expect(onToggle).toHaveBeenCalledTimes(1);
  });

  it("clears the busy state after the expansion frame runs", () => {
    const onToggle = vi.fn();
    render(<WorldSubtreeToggle expanded={false} onToggle={onToggle} />);
    fireEvent.click(screen.getByRole("button", { name: "World subtree" }));
    expect(screen.getByRole("status")).toHaveTextContent("Updating World subtree…");

    flushFrame();
    flushFrame();

    expect(onToggle).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("does not expand again when the subtree opened meanwhile", () => {
    const onToggle = vi.fn();
    const { rerender } = render(<WorldSubtreeToggle expanded={false} onToggle={onToggle} />);
    fireEvent.click(screen.getByRole("button", { name: "World subtree" }));
    rerender(<WorldSubtreeToggle expanded onToggle={onToggle} />);
    flushFrame();
    flushFrame();
    expect(onToggle).not.toHaveBeenCalled();
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("shows the busy state while collapsing too, and runs the collapse after it paints", () => {
    const onToggle = vi.fn();
    render(<WorldSubtreeToggle expanded onToggle={onToggle} />);
    fireEvent.click(screen.getByRole("button", { name: "World subtree" }));
    expect(screen.getByRole("status")).toHaveTextContent("Updating World subtree…");
    expect(onToggle).not.toHaveBeenCalled();

    flushFrame();
    flushFrame();
    expect(onToggle).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("ignores activation while the collapse is pending", () => {
    const onToggle = vi.fn();
    render(<WorldSubtreeToggle expanded onToggle={onToggle} />);
    fireEvent.click(screen.getByRole("button", { name: "World subtree" }));
    fireEvent.click(screen.getByRole("button", { name: "World subtree" }));
    flushFrame();
    flushFrame();
    expect(onToggle).toHaveBeenCalledTimes(1);
  });

  it("cancels a pending expansion on unmount", () => {
    const onToggle = vi.fn();
    const { unmount } = render(<WorldSubtreeToggle expanded={false} onToggle={onToggle} />);
    fireEvent.click(screen.getByRole("button", { name: "World subtree" }));
    unmount();
    flushFrame();
    flushFrame();
    expect(onToggle).not.toHaveBeenCalled();
  });
});
