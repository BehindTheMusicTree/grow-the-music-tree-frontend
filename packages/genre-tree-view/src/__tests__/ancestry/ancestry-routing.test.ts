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
      "M150,92 C150,108 94,108 94,124",
      "M250,30 V114 H106 V124",
      "M50,30 V118 H200 V124",
    ]);
  });

  it("routes a link through a side lane when a card blocks the straight descent", () => {
    const boxes = anchors({ M: card(150, 0), A: card(150, 62), G: card(150, 124) });
    const right: GenreAncestryLink[] = [{ parentId: "M", childId: "G", lane: { side: "right", index: 0 } }];
    expect(routeAncestryLinks(right, boxes, { left: 20, right: 30 }, 400)).toEqual(["M150,30 v6 H382 V118 H150 V124"]);
    const left: GenreAncestryLink[] = [{ parentId: "M", childId: "G", lane: { side: "left", index: 1 } }];
    expect(routeAncestryLinks(left, boxes, { left: 40, right: 30 }, 400)).toEqual(["M150,30 v6 H16 V118 H150 V124"]);
  });

  it("keeps a straight descent when the parent clears the card by more than the clearance", () => {
    const links: GenreAncestryLink[] = [{ parentId: "M", childId: "G", lane: { side: "right", index: 0 } }];
    const route = (x: number) => routeAncestryLinks(links, anchors({ M: card(x, 0), A: card(150, 62), G: card(150, 124) }), none, 400)[0];
    expect(route(178)).toBe("M178,30 V118 H150 V124");
    expect(route(177)).toContain(" v6 ");
  });

  it("spreads the ports of many parents over the card width", () => {
    const parents = Array.from({ length: 20 }, (_, i) => `P${i}`);
    const boxes = anchors({ G: card(500, 62, 72), ...Object.fromEntries(parents.map((id, i) => [id, card(20 + i * 50, 0)])) });
    const links = parents.map((parentId): GenreAncestryLink => ({ parentId, childId: "G", lane: null }));
    const ports = routeAncestryLinks(links, boxes, none, 1200).map((path) => Number(path.match(/ ([\d.]+),62$/)![1])).sort((a, b) => a - b);
    expect(ports[0]).toBeGreaterThanOrEqual(500 - 36 + 8 - 1e-6);
    expect(ports.at(-1)!).toBeLessThanOrEqual(500 + 36 - 8 + 1e-6);
    expect(Math.min(...ports.slice(1).map((x, i) => x - ports[i]))).toBeGreaterThanOrEqual(2);
  });
});
