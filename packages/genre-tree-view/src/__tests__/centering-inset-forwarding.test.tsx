import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";

// Pass-through spy: the centering math is covered on the hook, this checks what the renderer hands it.
vi.mock("../use-pan-zoom", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../use-pan-zoom")>();
  return { ...actual, usePanZoom: vi.fn(actual.usePanZoom) };
});

import { GenreTreeWheelRadialPopCore } from "../GenreTreeWheelRadialPopCore";
import type { GenreTreeNode } from "../types";
import { usePanZoom } from "../use-pan-zoom";

afterEach(() => {
  cleanup();
  vi.mocked(usePanZoom).mockClear();
});

const NODES: GenreTreeNode[] = [
  { id: "pop", parentId: null, name: "Mainstream Pop", itemCount: 1 },
  { id: "rock", parentId: null, name: "Rock", itemCount: 2 },
  { id: "punk", parentId: "rock", name: "Punk", itemCount: 1 },
];

it.each([
  ["centeringInset", { bottom: 320 }],
  ["centeringRevision", 2],
] as const)("%s reaches usePanZoom", (prop, value) => {
  render(<GenreTreeWheelRadialPopCore nodes={NODES} {...{ [prop]: value }} />);

  // Not the last call: the wheel renders nested trees with their own pan and zoom.
  const received = vi.mocked(usePanZoom).mock.calls.map((call) => call[3]?.[prop]);
  expect(received).toContain(value);
});
