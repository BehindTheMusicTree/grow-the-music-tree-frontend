import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";

// Pass-through spy: the centering math is covered on the hook, this checks what each renderer hands it.
vi.mock("../use-pan-zoom", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../use-pan-zoom")>();
  return { ...actual, usePanZoom: vi.fn(actual.usePanZoom) };
});

import { GenreTree } from "../GenreTree";
import { GenreTreeWheel } from "../GenreTreeWheel";
import { GenreTreeWheelRadial } from "../GenreTreeWheelRadial";
import { GenreTreeWheelRadialPopCore } from "../GenreTreeWheelRadialPopCore";
import { GenreTreeWheelRight } from "../GenreTreeWheelRight";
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

describe.each([
  ["centeringInset", { bottom: 320 }],
  ["centeringRevision", 2],
] as const)("%s", (prop, value) => {
  it.each([
    ["GenreTree", GenreTree],
    ["GenreTreeWheel", GenreTreeWheel],
    ["GenreTreeWheelRight", GenreTreeWheelRight],
    ["GenreTreeWheelRadial", GenreTreeWheelRadial],
    ["GenreTreeWheelRadialPopCore", GenreTreeWheelRadialPopCore],
  ] as const)("reaches usePanZoom from %s", (_name, Renderer) => {
    render(<Renderer nodes={Renderer === GenreTree ? NODES.filter((node) => node.id !== "pop") : NODES} {...{ [prop]: value }} />);

    // Not the last call: the wheels render nested trees with their own pan and zoom.
    const received = vi.mocked(usePanZoom).mock.calls.map((call) => call[3]?.[prop]);
    expect(received).toContain(value);
  });
});
