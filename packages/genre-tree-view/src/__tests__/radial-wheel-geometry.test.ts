import { describe, expect, it } from "vitest";
import {
  bisectAngles,
  calculateWheelRadiusForAngles,
  computeRadialLayout,
  computeSectorBounds,
  computeSectorSymmetricSpan,
  computeRootWedgeAxes,
  computeSectorWidths,
  findSectorAtAngle,
  pickEmptyLabelSpot,
  solveRingRadius,
  subdivideWedge,
} from "../radial-wheel-geometry";

describe("computeRadialLayout", () => {
  it("returns [] for an empty weights array", () => {
    expect(computeRadialLayout([], 0, 90)).toEqual([]);
  });

  it("throws when any weight is non-positive", () => {
    expect(() => computeRadialLayout([1, 0, 1], 0, 90)).toThrow();
    expect(() => computeRadialLayout([1, -2, 1], 0, 90)).toThrow();
  });

  it("evenly spaces all roots at 90-degree steps when weights are uniform (rootCount 4)", () => {
    const layout = computeRadialLayout([1, 1, 1, 1], 0, 0);
    expect(layout).toEqual([
      { rootIndex: 0, angle: 0 },
      { rootIndex: 1, angle: 90 },
      { rootIndex: 2, angle: 180 },
      { rootIndex: 3, angle: 270 },
    ]);
  });

  it("applies the landingAngle offset to every slot", () => {
    const layout = computeRadialLayout([1, 1, 1, 1], 0, 90);
    expect(layout.map((s) => s.angle)).toEqual([90, 180, 270, 0]);
  });

  it("lands the clicked root at exactly landingAngle regardless of clickedIndex", () => {
    for (let clicked = 0; clicked < 4; clicked++) {
      const layout = computeRadialLayout([1, 1, 1, 1], clicked, 90);
      expect(layout[clicked]).toEqual({ rootIndex: clicked, angle: 90 });
    }
  });

  it("evenly spaces all 5 roots at 72-degree steps when weights are uniform", () => {
    const layout = computeRadialLayout([1, 1, 1, 1, 1], 0, 0);
    expect(layout).toEqual([
      { rootIndex: 0, angle: 0 },
      { rootIndex: 1, angle: 72 },
      { rootIndex: 2, angle: 144 },
      { rootIndex: 3, angle: 216 },
      { rootIndex: 4, angle: 288 },
    ]);
  });

  it("recomputes evenly-spaced angles from the newly clicked root when weights are uniform", () => {
    const layout = computeRadialLayout([1, 1, 1, 1, 1], 2, 0);
    const byIndex = layout.reduce<Record<number, (typeof layout)[number]>>(
      (acc, slot) => {
        acc[slot.rootIndex] = slot;
        return acc;
      },
      {},
    );

    expect(byIndex[2]).toEqual({ rootIndex: 2, angle: 0 });
    expect(byIndex[3]).toEqual({ rootIndex: 3, angle: 72 });
    expect(byIndex[4]).toEqual({ rootIndex: 4, angle: 144 });
    expect(byIndex[0]).toEqual({ rootIndex: 0, angle: 216 });
    expect(byIndex[1]).toEqual({ rootIndex: 1, angle: 288 });
  });

  it("evenly spaces all 6 roots at 60-degree steps when weights are uniform", () => {
    const layout = computeRadialLayout([1, 1, 1, 1, 1, 1], 0, 0);
    const byIndex = layout.reduce<Record<number, (typeof layout)[number]>>(
      (acc, slot) => {
        acc[slot.rootIndex] = slot;
        return acc;
      },
      {},
    );

    expect(byIndex[0]).toEqual({ rootIndex: 0, angle: 0 });
    expect(byIndex[1]).toEqual({ rootIndex: 1, angle: 60 });
    expect(byIndex[2]).toEqual({ rootIndex: 2, angle: 120 });
    expect(byIndex[3]).toEqual({ rootIndex: 3, angle: 180 });
    expect(byIndex[4]).toEqual({ rootIndex: 4, angle: 240 });
    expect(byIndex[5]).toEqual({ rootIndex: 5, angle: 300 });
  });

  it("evenly spaces all 7 roots at 360/7-degree steps when weights are uniform", () => {
    const layout = computeRadialLayout([1, 1, 1, 1, 1, 1, 1], 0, 0);
    const byIndex = layout.reduce<Record<number, (typeof layout)[number]>>(
      (acc, slot) => {
        acc[slot.rootIndex] = slot;
        return acc;
      },
      {},
    );

    const step = 360 / 7;
    for (let i = 0; i < 7; i++) {
      expect(byIndex[i]).toEqual({
        rootIndex: i,
        angle: expect.closeTo(i * step, 6),
      });
    }
  });

  it("produces exactly one entry per ring index for N up to 13 with uniform weights", () => {
    for (let n = 1; n <= 13; n++) {
      const weights = new Array(n).fill(1);
      for (let clicked = 0; clicked < n; clicked++) {
        const layout = computeRadialLayout(weights, clicked, 90);
        expect(layout.length).toBe(n);
        expect(new Set(layout.map((s) => s.rootIndex)).size).toBe(n);

        for (const slot of layout) {
          expect(slot.angle).toBeGreaterThanOrEqual(0);
          expect(slot.angle).toBeLessThan(360);
        }
        expect(layout.find((s) => s.rootIndex === clicked)).toEqual({
          rootIndex: clicked,
          angle: 90,
        });
      }
    }
  });

  it("gives each root an arc proportional to its own weight, centered at its own angle", () => {
    // total weight 4, unit = 90deg/weight: root 0 and 1 each get a 90deg-wide arc, root 2 (weight
    // 2) gets a 180deg-wide arc twice as wide. Hand-computed boundaries (cumulative, offset so
    // root 0's arc is centered on landingAngle=0): root 0 spans [-45, 45], root 1 spans [45, 135],
    // root 2 spans [135, 315] (wrapping to -45) — so their centers are 0, 90, and 225.
    const layout = computeRadialLayout([1, 1, 2], 0, 0);
    expect(layout).toEqual([
      { rootIndex: 0, angle: 0 },
      { rootIndex: 1, angle: 90 },
      { rootIndex: 2, angle: 225 },
    ]);
  });

  it("still lands the clicked (heavier) root exactly at landingAngle, ring order unchanged", () => {
    // Same weights as above but clicking root 2 (the heavy one) instead of root 0. Ring order
    // starting at root 2 is [2, 0, 1]; root 2's own 180deg-wide arc is centered on landingAngle=90,
    // so it spans [0, 180]. Root 0 (weight 1, 90deg-wide) follows, spanning [180, 270], centered at
    // 225. Root 1 (weight 1, 90deg-wide) follows that, spanning [270, 360], centered at 315.
    const layout = computeRadialLayout([1, 1, 2], 2, 90);
    expect(layout).toEqual([
      { rootIndex: 0, angle: 225 },
      { rootIndex: 1, angle: 315 },
      { rootIndex: 2, angle: 90 },
    ]);
  });

  it("gives a root with a much larger weight a proportionally wider gap to its neighbors", () => {
    // Root 3's weight (7) dwarfs its three weight-1 neighbors, so both gaps touching it (to root 2
    // and wrapping around to root 0) should be much wider than the gap between two light roots.
    const layout = computeRadialLayout([1, 1, 1, 7], 0, 0);
    const byIndex = layout.reduce<Record<number, (typeof layout)[number]>>(
      (acc, slot) => {
        acc[slot.rootIndex] = slot;
        return acc;
      },
      {},
    );

    const lightGap = byIndex[1].angle - byIndex[0].angle;
    const heavyGap = byIndex[3].angle - byIndex[2].angle;
    expect(heavyGap).toBeGreaterThan(lightGap);
  });
});

describe("computeSectorWidths", () => {
  it("splits equal weights into equal widths", () => {
    expect(computeSectorWidths([1, 1, 1])).toEqual([120, 120, 120]);
  });

  it("gives a much smaller root a proportionally small width even between much larger neighbors", () => {
    // Reproduces the reported bug: a root with weight 3 sandwiched between weight-25 and weight-21
    // neighbors (out of 190 total) should get ~5.68deg, not the ~25deg neighbor-bisection produced.
    const weights = [36, 34, 24, 25, 3, 21, 28, 19];
    const total = weights.reduce((sum, weight) => sum + weight, 0);
    const widths = computeSectorWidths(weights);
    expect(widths[4]).toBeCloseTo((3 / total) * 360, 5);
    expect(widths[4]).toBeLessThan(6);
  });

  it("widths sum to 360", () => {
    const widths = computeSectorWidths([5, 12, 3, 40]);
    expect(widths.reduce((sum, width) => sum + width, 0)).toBeCloseTo(360, 10);
  });
});

describe("subdivideWedge", () => {
  it("returns [] for an empty weights array", () => {
    expect(subdivideWedge(90, 80, [])).toEqual([]);
  });

  it("leaves a single weight's slice matching the whole wedge", () => {
    const [slice] = subdivideWedge(90, 80, [1]);
    expect(slice.centerDeg).toBeCloseTo(90, 10);
    expect(slice.spanDeg).toBeCloseTo(80, 10);
  });

  it("splits equal weights into equal, adjacent slices spanning the whole wedge", () => {
    const slices = subdivideWedge(0, 60, [1, 1, 1]);
    expect(slices.map((s) => s.spanDeg)).toEqual([20, 20, 20]);
    expect(slices.map((s) => s.centerDeg)).toEqual([-20, 0, 20]);
  });

  it("gives uneven weights proportionally uneven spans that still sum to the wedge span", () => {
    const slices = subdivideWedge(0, 80, [1, 3]);
    expect(slices[0].spanDeg).toBeCloseTo(20, 10);
    expect(slices[1].spanDeg).toBeCloseTo(60, 10);
    expect(slices.reduce((sum, s) => sum + s.spanDeg, 0)).toBeCloseTo(80, 10);
  });
});

describe("bisectAngles", () => {
  it("averages two angles that are already close together", () => {
    expect(bisectAngles(0, 90)).toBe(45);
    expect(bisectAngles(90, 0)).toBe(45);
  });

  it("takes the shorter arc across a 0/360 wraparound instead of the long way round", () => {
    expect(bisectAngles(350, 10)).toBe(360);
    expect(bisectAngles(10, 350)).toBe(0);
  });

  it("handles continuous/unwrapped angles outside [0, 360) the same way", () => {
    expect(bisectAngles(370, 350)).toBe(360);
    expect(bisectAngles(-10, 10)).toBe(0);
  });
});

describe("computeSectorBounds", () => {
  it("splits an evenly-spaced 4-root ring into four 90-degree sectors centered on each root", () => {
    const angles = [0, 90, 180, 270];
    expect(computeSectorBounds(angles, 0)).toEqual({ start: -45, end: 45 });
    expect(computeSectorBounds(angles, 1)).toEqual({ start: 45, end: 135 });
    expect(computeSectorBounds(angles, 2)).toEqual({ start: 135, end: 225 });
    expect(computeSectorBounds(angles, 3)).toEqual({ start: 225, end: 315 });
  });

  it("gives each of 2 roots a full 180-degree sector with no chord-clipping gap", () => {
    const angles = [0, 180];
    const first = computeSectorBounds(angles, 0);
    const second = computeSectorBounds(angles, 1);
    expect(first.end - first.start).toBe(180);
    expect(second.end - second.start).toBe(180);
    // Together the two sectors must cover the full circle exactly once, with no gap or overlap.
    expect(first.end).toBe(second.start);
    expect(second.end - first.start).toBe(360);
  });

  it("keeps both bounds anchored in the same continuous frame as the root's own angle, unlike naively differencing independently-anchored dividers", () => {
    // Every root's continuous angle has wound up a full lap outside [0, 360) (as if
    // continuousAngleByRootId accumulated one extra lap across repeated re-layouts), while their
    // relative order/spacing stays the same evenly-spaced 4-root ring as the first test above.
    const angles = [-360, -270, -180, -90];
    const { start, end } = computeSectorBounds(angles, 0);
    expect(end - start).toBe(90);
    expect(start).toBe(-405);
    expect(end).toBe(-315);
  });
});

describe("computeSectorSymmetricSpan", () => {
  it("equals the full sector width when the root's angle is centered in its sector (evenly-spaced ring)", () => {
    const angles = [0, 90, 180, 270];
    for (let i = 0; i < angles.length; i++) {
      expect(computeSectorSymmetricSpan(angles, i)).toBe(90);
    }
  });

  it("caps at twice the smaller side when the root's sector is asymmetric, so a wedge centered on the root's own angle never spills past the tighter boundary", () => {
    // Root 1 sits much closer to root 0 (10deg away) than to root 2 (170deg away), so its sector
    // (computeSectorBounds) is highly asymmetric: only 5deg of room on the tight side, 85deg on
    // the other. A symmetric wedge must be capped at 2*5=10deg to stay within [start, end] on both
    // sides at once.
    const angles = [0, 10, 180];
    const { start, end } = computeSectorBounds(angles, 1);
    const span = computeSectorSymmetricSpan(angles, 1);
    const mine = angles[1];

    expect(span).toBeCloseTo(10);
    // A symmetric wedge of this span centered on `mine` must land fully inside [start, end].
    expect(mine - span / 2).toBeGreaterThanOrEqual(start - 1e-9);
    expect(mine + span / 2).toBeLessThanOrEqual(end + 1e-9);
  });

  it("never exceeds the raw sector width (end - start)", () => {
    const angles = [0, 10, 180];
    for (let i = 0; i < angles.length; i++) {
      const { start, end } = computeSectorBounds(angles, i);
      expect(computeSectorSymmetricSpan(angles, i)).toBeLessThanOrEqual(
        end - start + 1e-9,
      );
    }
  });
});

describe("calculateWheelRadiusForAngles", () => {
  it("falls back to the base radius for 0 or 1 angles", () => {
    expect(calculateWheelRadiusForAngles([], 350, 260)).toBe(260);
    expect(calculateWheelRadiusForAngles([90], 350, 260)).toBe(260);
  });

  it("falls back to the base radius when it's already big enough for the gap/chip size", () => {
    expect(calculateWheelRadiusForAngles([0, 90, 180, 270], 10, 260)).toBe(260);
  });

  it("grows past the base radius to clear the smallest gap between tightly clustered angles", () => {
    const angles = [0, 10, 90, 180, 270];
    const radius = calculateWheelRadiusForAngles(angles, 350, 260);
    expect(radius).toBeGreaterThan(260);

    const chordBetweenClosest = 2 * radius * Math.sin((10 * Math.PI) / 360);
    expect(chordBetweenClosest).toBeGreaterThanOrEqual(350);
  });

  it("accounts for the wraparound gap between the last and first angle", () => {
    const angles = [0, 100, 200];
    const radius = calculateWheelRadiusForAngles(angles, 350, 260);

    const wraparoundGapDeg = 360 - 200;
    const chordAcrossWraparound =
      2 * radius * Math.sin((wraparoundGapDeg * Math.PI) / 360);
    expect(chordAcrossWraparound).toBeGreaterThanOrEqual(350);
  });
});

describe("solveRingRadius", () => {
  it("returns the floor when the ring already fits there", () => {
    expect(solveRingRadius(() => 1, 500)).toBe(500);
  });

  it("finds the smallest radius whose chord-sized needs fit the circle", () => {
    // 60 chips 100px wide need 60·100/R rad → fits from R = 6000/2π ≈ 955
    const radius = solveRingRadius((r) => (60 * 100) / r, 300);
    expect(radius).toBeGreaterThanOrEqual(6000 / (2 * Math.PI));
    expect(radius).toBeLessThan(6000 / (2 * Math.PI) + 1.01);
  });

  // The radius fits, and one unit below it does not. Both demand shapes below are monotone.
  const expectSmallestFit = (demand: (r: number) => number, radius: number) => {
    expect(demand(radius)).toBeLessThanOrEqual(2 * Math.PI);
    expect(demand(radius - 1)).toBeGreaterThan(2 * Math.PI);
  };

  it("finds the smallest fit when demand falls slower than 1/radius", () => {
    const demand = (r: number) => 200 / Math.sqrt(r);
    expectSmallestFit(demand, solveRingRadius(demand, 300));
  });

  it("finds the smallest fit when demand falls faster than 1/radius", () => {
    const demand = (r: number) => (6000 * 1000) / (r * r);
    expectSmallestFit(demand, solveRingRadius(demand, 300));
  });
});

describe("solveRingRadius evaluations", () => {
  it("converges on the reciprocal demand within a few evaluations and the same precision", () => {
    let calls = 0;
    const radius = solveRingRadius((r) => {
      calls++;
      return (60 * 100) / r;
    }, 300);
    const exact = 6000 / (2 * Math.PI);
    expect(calls).toBeLessThanOrEqual(7);
    expect(radius).toBeGreaterThanOrEqual(exact);
    expect(radius).toBeLessThan(exact + 1.01);
  });

  it("returns the measured fitting endpoint after one evaluation when the floor already fits", () => {
    let calls = 0;
    expect(solveRingRadius(() => (calls++, 1), 500)).toBe(500);
    expect(calls).toBe(1);
  });
});

describe("findSectorAtAngle", () => {
  const sectors = [
    { id: "a", center: 0, span: 90 },
    { id: "b", center: 450, span: 90 },
  ];

  it("matches across the 0/360 wrap and any winding", () => {
    expect(findSectorAtAngle(350, sectors)).toBe("a");
    expect(findSectorAtAngle(-20, sectors)).toBe("a");
    expect(findSectorAtAngle(100, sectors)).toBe("b");
    expect(findSectorAtAngle(200, sectors)).toBeNull();
  });
});

describe("calculateWheelRadiusForAngles degenerate gaps", () => {
  it("returns the base radius when two chips share an angle", () => {
    expect(calculateWheelRadiusForAngles([10, 10], 100, 300)).toBe(300);
  });
});

describe("pickEmptyLabelSpot", () => {
  const area = { x0: 0, y0: 0, x1: 100, y1: 100 };

  it("avoids obstacles and honours the preferred region", () => {
    const left = { x0: 0, y0: 0, x1: 50, y1: 100 };
    const spot = pickEmptyLabelSpot(area, 20, 10, [left], (x) => x > 80)!;
    expect(spot.x - 10).toBeGreaterThanOrEqual(50);
    expect(spot.x).toBeGreaterThan(80);
  });

  it("returns null when every spot is blocked", () => {
    expect(pickEmptyLabelSpot(area, 20, 10, [area])).toBeNull();
  });

  it("returns null when the label is larger than the area", () => {
    expect(pickEmptyLabelSpot(area, 200, 10, [])).toBeNull();
    expect(pickEmptyLabelSpot(area, 20, 200, [])).toBeNull();
  });

  it("accepts any free spot when no preference is given", () => {
    expect(pickEmptyLabelSpot(area, 20, 10, [])).not.toBeNull();
  });
});

describe("computeRootWedgeAxes", () => {
  const base = { sectorSpanDeg: 60, chipHalfDeg: 5, popNeedDeg: 20 };

  it("follows the chip fully when nothing clamps", () => {
    expect(computeRootWedgeAxes({ ...base, chipOffsetDeg: 8 })).toEqual({
      chipOffsetDeg: 8,
      popOffsetDeg: 8,
      popSpanDeg: 44,
    });
  });

  it("clamps the chip to the sector minus its half width", () => {
    const axes = computeRootWedgeAxes({
      ...base,
      chipOffsetDeg: 40,
      popNeedDeg: 0,
    });
    expect(axes.chipOffsetDeg).toBe(25);
  });

  it("stops the pop axis short when its need is large, the chip still reaching its offset", () => {
    const axes = computeRootWedgeAxes({
      ...base,
      chipOffsetDeg: 20,
      popNeedDeg: 50,
    });
    expect(axes.chipOffsetDeg).toBe(20);
    expect(axes.popOffsetDeg).toBe(5);
    expect(axes.popSpanDeg).toBe(50);
  });

  it("never drops the pop span below its need and keeps its edges inside the sector", () => {
    for (const chipOffsetDeg of [-40, -12, 0, 7, 30]) {
      for (const popNeedDeg of [0, 20, 55, 60]) {
        const { popOffsetDeg, popSpanDeg } = computeRootWedgeAxes({
          ...base,
          chipOffsetDeg,
          popNeedDeg,
        });
        expect(popSpanDeg).toBeGreaterThanOrEqual(popNeedDeg - 1e-9);
        expect(popOffsetDeg - popSpanDeg / 2).toBeGreaterThanOrEqual(
          -30 - 1e-9,
        );
        expect(popOffsetDeg + popSpanDeg / 2).toBeLessThanOrEqual(30 + 1e-9);
      }
    }
  });

  it("handles negative offsets symmetrically", () => {
    const pos = computeRootWedgeAxes({
      ...base,
      chipOffsetDeg: 20,
      popNeedDeg: 50,
    });
    const neg = computeRootWedgeAxes({
      ...base,
      chipOffsetDeg: -20,
      popNeedDeg: 50,
    });
    expect(neg.chipOffsetDeg).toBe(-pos.chipOffsetDeg);
    expect(neg.popOffsetDeg).toBe(-pos.popOffsetDeg);
    expect(neg.popSpanDeg).toBe(pos.popSpanDeg);
  });
});
