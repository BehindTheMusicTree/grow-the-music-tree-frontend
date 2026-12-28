import { describe, expect, it } from "vitest";

import type { GenreAncestryLink } from "../../ancestry-layout";
import { routeAncestryLinks, type AncestryAnchor } from "../../ancestry-routing";

const card = (x: number, top: number, width = 50): AncestryAnchor => ({ left: x - width / 2, right: x + width / 2, x, top, bottom: top + 30 });
const anchors = (boxes: Record<string, AncestryAnchor>) => new Map(Object.entries(boxes));
const none = { left: 0, right: 0 };

describe("routeAncestryLinks", () => {
  it("curves links between adjacent rows", () => {
    const links: GenreAncestryLink[] = [{ parentId: "P", childId: "G", lane: null }];
    expect(routeAncestryLinks(links, anchors({ P: card(100, 0), G: card(150, 62) }), none, 400)).toEqual(["M100,30 C100,46 150,46 150,62"]);
  });

  it("gives opposite-side lanes that end in one row distinct turn heights, longest run closest to the card", () => {
    const boxes = anchors({ X: card(50, 0), Z: card(150, 0), Y: card(250, 0), M: card(150, 62), P: card(100, 124), Q: card(200, 124), G: card(150, 186) });
    const links: GenreAncestryLink[] = [
      { parentId: "M", childId: "P", lane: null },
      { parentId: "Y", childId: "P", lane: { side: "right", index: 0 } },
      { parentId: "X", childId: "Q", lane: { side: "left", index: 0 } },
    ];
    expect(routeAncestryLinks(links, boxes, none, 400)).toEqual([
      `M150,92 C150,108 95,108 95,${140 - Math.sqrt(231)}`,
      `M250,30 V96 C250,108 105,108 105,${140 - Math.sqrt(231)}`,
      "M50,30 V100 C50,112 200,112 200,124",
    ]);
  });

  it("reaches outer children with the same S shape as other branches, clear of the middle row", () => {
    const boxes = anchors({ W: card(150, 0), E: card(150, 62), M: card(50, 120), A: card(250, 120) });
    const links: GenreAncestryLink[] = [
      { parentId: "W", childId: "M", lane: { side: "left", index: 0 } },
      { parentId: "W", childId: "A", lane: { side: "right", index: 0 } },
    ];
    routeAncestryLinks(links, boxes, none, 300).forEach((path, index) => {
      const x = index === 0 ? 50 : 250;
      const [, bend, end] = path.match(new RegExp(`^M150,30 C150,([\\d.]+) ${x},\\1 ${x},([\\d.]+) V120$`))!.map(Number);
      expect(bend).toBeCloseTo((30 + end) / 2);
      for (let t = 0; t <= 1; t += 0.01) {
        const px = 150 + (x - 150) * (3 * t ** 2 - 2 * t ** 3);
        const py = 30 * (1 - t) ** 3 + 3 * bend * t * (1 - t) + end * t ** 3;
        if (py >= 62 && py <= 92) expect(Math.abs(px - 150)).toBeGreaterThan(25);
      }
    });
  });

  it("ignores a node lying past the destination column", () => {
    const boxes = anchors({ W: card(150, 0), E: card(150, 62), F: card(320, 62), A: card(250, 120) });
    const links: GenreAncestryLink[] = [{ parentId: "W", childId: "A", lane: { side: "right", index: 0 } }];
    expect(routeAncestryLinks(links, boxes, none, 400)[0]).toMatch(/^M150,30 C150,[\d.]+ 250,[\d.]+ 250,[\d.]+ V120$/);
  });

  it("routes a link through a side lane when a card blocks the straight descent", () => {
    const boxes = anchors({ M: card(150, 0), A: card(150, 62), G: card(150, 124) });
    const right: GenreAncestryLink[] = [{ parentId: "M", childId: "G", lane: { side: "right", index: 0 } }];
    expect(routeAncestryLinks(right, boxes, { left: 20, right: 30 }, 400)).toEqual(["M150,30 C150,42 382,42 382,54 V100 C382,112 150,112 150,124"]);
    const left: GenreAncestryLink[] = [{ parentId: "M", childId: "G", lane: { side: "left", index: 1 } }];
    expect(routeAncestryLinks(left, boxes, { left: 40, right: 30 }, 400)).toEqual(["M150,30 C150,42 16,42 16,54 V100 C16,112 150,112 150,124"]);
  });

  it("keeps a straight descent when the parent clears the card by more than the clearance", () => {
    const links: GenreAncestryLink[] = [{ parentId: "M", childId: "G", lane: { side: "right", index: 0 } }];
    const route = (x: number) => routeAncestryLinks(links, anchors({ M: card(x, 0), A: card(150, 62), G: card(150, 124) }), none, 400)[0];
    expect(route(178)).toBe("M178,30 V100 C178,112 150,112 150,124");
    expect(route(177)).toContain(" C177,42 ");
  });

  it("spreads the ports of many parents along the circle", () => {
    const parents = Array.from({ length: 20 }, (_, i) => `P${i}`);
    const boxes = anchors({ G: card(500, 62, 72), ...Object.fromEntries(parents.map((id, i) => [id, card(20 + i * 50, 0)])) });
    const links = parents.map((parentId): GenreAncestryLink => ({ parentId, childId: "G", lane: null }));
    const ports = routeAncestryLinks(links, boxes, none, 1200).map((path) => path.split(" ").pop()!.split(",").map(Number));
    for (const [x, y] of ports) expect(Math.hypot(x - 500, y - 78)).toBeCloseTo(16);
    expect(new Set(ports.map(([x]) => x)).size).toBe(parents.length);
  });
});
