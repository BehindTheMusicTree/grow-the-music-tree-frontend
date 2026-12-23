import type { Box } from "@behindthemusictree/ui";

export interface RadialSlot {
  rootIndex: number;
  angle: number;
}

/** Full radial layout for `weights.length` roots (fixed ring order) with `clickedIndex` landing at
 * `landingAngle` (CSS `rotate()` convention: 0 = top, clockwise; 90 = right, this wheel's
 * confirmed landing direction). Every root gets an arc proportional to its own `weights` entry
 * (its subtree's node count) rather than an equal `360/rootCount` share — a root with more nodes
 * occupies proportionally more of the circle. Ring order is unchanged: roots are still laid out
 * in order starting at the clicked root, walking the ring from `clickedIndex`. Each root's angle
 * is the center of its own proportionally-sized arc, so the clicked root's arc is centered exactly
 * on `landingAngle`, matching the even-spacing case's guarantee that the clicked root's own angle
 * equals `landingAngle`. Every root is fully developed. Returns one entry per ring index
 * (0..weights.length-1), indexable by the same index groupNodesByRoot's output uses. Empty for
 * `weights.length <= 0`. Every weight must be positive (a root's own weight is its subtree's node
 * count, which always includes the root itself, so a zero/negative weight indicates invalid
 * input rather than a real, reachable state) — throws otherwise rather than silently coercing it. */
export function computeRadialLayout(weights: number[], clickedIndex: number, landingAngle: number): RadialSlot[] {
  const rootCount = weights.length;
  if (rootCount <= 0) return [];

  if (weights.some((weight) => weight <= 0)) {
    throw new Error("computeRadialLayout: every root weight (node count) must be positive");
  }

  const total = weights.reduce((sum, weight) => sum + weight, 0);
  const orderedWidths = weights.map((_, i) => (weights[(clickedIndex + i) % rootCount] / total) * 360);

  const slots: RadialSlot[] = new Array(rootCount);
  let boundary = landingAngle - orderedWidths[0] / 2;
  for (let i = 0; i < rootCount; i++) {
    const width = orderedWidths[i];
    const rootIndex = (clickedIndex + i) % rootCount;
    slots[rootIndex] = { rootIndex, angle: (((boundary + width / 2) % 360) + 360) % 360 };
    boundary += width;
  }

  return slots;
}

/** Each root's true angular sector width in degrees, proportional to its own `weights` entry out
 * of the total — the same per-root share `computeRadialLayout` uses internally to place chips, but
 * exposed directly so callers reconstructing a root's sector bounds (dividers, colored wash, wedge
 * caps) can derive them from the actual weights instead of bisecting neighboring roots' angles
 * (which only approximates the true bounds, and badly so when neighbors' weights differ a lot from
 * the root's own — see computeSectorBounds). */
export function computeSectorWidths(weights: number[]): number[] {
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  return weights.map((weight) => (weight / total) * 360);
}

/** Splits a wedge (centered on `wedgeCenterDeg`, spanning `wedgeSpanDeg`) into `weights.length`
 * sub-wedges, each proportional to its own weight — same proportional-width logic as
 * `computeSectorWidths`, applied within a wedge instead of the full 360deg circle. A wedge, unlike
 * the full ring, never wraps past 360, so sub-wedges are simply laid out left to right from the
 * wedge's own start angle. Returns each sub-wedge's own center angle and span, in the same order
 * as `weights`. Empty for `weights.length <= 0`. */
export function subdivideWedge(
  wedgeCenterDeg: number,
  wedgeSpanDeg: number,
  weights: number[],
): { centerDeg: number; spanDeg: number }[] {
  if (weights.length <= 0) return [];

  const total = weights.reduce((sum, weight) => sum + weight, 0);
  const spans = weights.map((weight) => (weight / total) * wedgeSpanDeg);

  const slices: { centerDeg: number; spanDeg: number }[] = [];
  let boundary = wedgeCenterDeg - wedgeSpanDeg / 2;
  for (const spanDeg of spans) {
    slices.push({ centerDeg: boundary + spanDeg / 2, spanDeg });
    boundary += spanDeg;
  }
  return slices;
}

/** Axes of a ring root's sector. The chip always follows its requested offset (clamped only so it
 * stays a chip's half-width inside the sector); the pop wedge follows the chip only as far as its
 * measured need allows, so its span never drops below `popNeedDeg`. The far edge of the pop wedge
 * stays on the sector edge: `popSpanDeg = sectorSpanDeg - 2 * |popOffsetDeg|`. Offsets are relative
 * to the sector's center. */
export function computeRootWedgeAxes({
  chipOffsetDeg,
  sectorSpanDeg,
  chipHalfDeg,
  popNeedDeg,
}: {
  chipOffsetDeg: number;
  sectorSpanDeg: number;
  chipHalfDeg: number;
  popNeedDeg: number;
}): { chipOffsetDeg: number; popOffsetDeg: number; popSpanDeg: number } {
  const clampAbs = (value: number, limit: number) => Math.max(-limit, Math.min(limit, value));
  const chip = clampAbs(chipOffsetDeg, Math.max(0, sectorSpanDeg / 2 - chipHalfDeg));
  const popOffsetDeg = clampAbs(chip, Math.max(0, (sectorSpanDeg - popNeedDeg) / 2));
  return { chipOffsetDeg: chip, popOffsetDeg, popSpanDeg: sectorSpanDeg - 2 * Math.abs(popOffsetDeg) };
}

/** Midpoint angle between two chip angles that may be continuous/unwrapped (e.g. from
 * computeContinuousAngles), taking the shorter arc between them rather than always going the
 * increasing-angle way — brings `b` within 180 degrees of `a` before averaging, so the divider
 * sits between the two chips visually instead of on the far side of the circle. Used to place a
 * radial divider on the boundary between two angularly-adjacent roots. */
export function bisectAngles(a: number, b: number): number {
  const diff = b - a;
  const adjustedB = diff > 180 ? b - 360 : diff < -180 ? b + 360 : b;
  return (a + adjustedB) / 2;
}

/** Start/end angle (continuous, CSS `rotate()` convention — may exceed 360 or go negative, same as
 * `continuousAngleByRootId`) of the sector belonging to the root at `index` in `continuousAngles`
 * (ring order). Both bounds are computed anchored on that root's own continuous angle (`bisectAngles(mine, neighbor)`,
 * not the reverse) so they land in the same unwrapped frame as each other regardless of how far
 * `continuousAngleByRootId` has wound up over prior re-layouts — `end - start` is always the
 * sector's true sweep instead of an arbitrary multiple of 360 off, unlike naively differencing two
 * independently-anchored `dividerAngles` entries.
 *
 * n === 2 is special-cased: with only one other root, `prev` and `next` are the same root, so the
 * general formula above degenerates to a zero-width sector (both bounds land on the same
 * shortest-arc bisection). There, the single boundary between the two roots and its opposite point
 * (+/- 180) are each root's two bounds — same as the two (coincident) entries dividerAngles
 * produces for n === 2, just split into the two 180-degree halves they actually imply. */
export function computeSectorBounds(
  continuousAngles: number[],
  index: number,
): { start: number; end: number } {
  const n = continuousAngles.length;
  const mine = continuousAngles[index];

  if (n === 2) {
    const other = continuousAngles[(index + 1) % 2];
    const boundary = bisectAngles(mine, other);
    return mine < boundary ? { start: boundary - 180, end: boundary } : { start: boundary, end: boundary + 180 };
  }

  const prev = continuousAngles[(index - 1 + n) % n];
  const next = continuousAngles[(index + 1) % n];
  return { start: bisectAngles(mine, prev), end: bisectAngles(mine, next) };
}

/** Widest symmetric wedge, centered on the root's own angle (`continuousAngles[index]`), that still
 * fits entirely within that root's actual angular sector (see `computeSectorBounds`) — twice the
 * smaller of the two distances from the root's own angle to each of its sector's bounds. A sector
 * isn't generally symmetric around the root's own angle (neighbors can sit at uneven angular
 * distances, e.g. when `computeRadialLayout` gives roots weight-proportional arc widths), so capping
 * a symmetric wedge at the raw sector width (`end - start`) lets the wider side spill past its
 * boundary into the neighboring sector even though the narrower side has no slack to give. */
export function computeSectorSymmetricSpan(continuousAngles: number[], index: number): number {
  const mine = continuousAngles[index];
  const { start, end } = computeSectorBounds(continuousAngles, index);
  return 2 * Math.min(mine - start, end - mine);
}

/** Generalizes calculateWheelRadius's chord-overlap guarantee (see wheel-geometry.ts) to
 * non-uniformly-spaced angles: the ring only needs to grow enough to clear the SMALLEST adjacent
 * gap actually present (including the wraparound gap from the last angle back to the first), not
 * a uniform 360/n gap. Falls back to baseRadius when there are fewer than 2 angles, since a
 * single chip has no neighbor to overlap. */
export function calculateWheelRadiusForAngles(angles: number[], maxChipWidth: number, baseRadius: number): number {
  if (angles.length < 2) return baseRadius;

  const sorted = [...angles].sort((a, b) => a - b);
  let minGapDeg = 360;
  for (let i = 0; i < sorted.length; i++) {
    const next = i < sorted.length - 1 ? sorted[i + 1] : sorted[0] + 360;
    minGapDeg = Math.min(minGapDeg, next - sorted[i]);
  }
  if (minGapDeg <= 0) return baseRadius;

  const CHIP_GAP = 16;
  const requiredRadius = (maxChipWidth + CHIP_GAP) / (2 * Math.sin((minGapDeg * Math.PI) / 360));
  return Math.max(baseRadius, requiredRadius);
}

/** Smallest radius ≥ `floorRadius` at which `angleNeededAt(radius)` (rad, non-increasing in
 * radius) fits the full circle — binary-searched since what a ring needs depends on its radius. */
export function solveRingRadius(angleNeededAt: (radius: number) => number, floorRadius: number): number {
  // Demand is close to proportional to 1/radius, so the zero of the excess is interpolated in 1/radius.
  // Bisection takes over whenever a step fails to halve the bracket, which bounds the worst case.
  const excess = (radius: number) => angleNeededAt(radius) - 2 * Math.PI;
  if (excess(floorRadius) <= 0) return floorRadius;
  let lo = floorRadius;
  let fLo = excess(lo);
  let hi = floorRadius * 2;
  let fHi = excess(hi);
  while (fHi > 0) {
    lo = hi;
    fLo = fHi;
    hi *= 2;
    fHi = excess(hi);
  }
  let bisectNext = false;
  while (hi - lo > 1) {
    const width = hi - lo;
    const interpolated = 1 / (1 / lo + (fLo / (fLo - fHi)) * (1 / hi - 1 / lo));
    const useBisection = bisectNext || !(interpolated > lo && interpolated < hi);
    const mid = useBisection ? (lo + hi) / 2 : interpolated;
    const fMid = excess(mid);
    if (fMid <= 0) {
      hi = mid;
      fHi = fMid;
    } else {
      lo = mid;
      fLo = fMid;
    }
    // A root found by interpolation sits next to the moved endpoint: one unit toward the other end
    // settles the precision in one more evaluation instead of a long one-sided creep.
    if (!useBisection && hi - lo > 1) {
      const probe = fMid <= 0 ? hi - 1 : lo + 1;
      if (probe > lo && probe < hi) {
        const fProbe = excess(probe);
        if (fMid <= 0) {
          if (fProbe > 0) {
            lo = probe;
            fLo = fProbe;
          } else {
            hi = probe;
            fHi = fProbe;
          }
        } else if (fProbe <= 0) {
          hi = probe;
          fHi = fProbe;
        } else {
          lo = probe;
          fLo = fProbe;
        }
      }
    }
    bisectNext = hi - lo > width / 2;
  }
  return hi;
}

const boxesOverlap = (a: Box, b: Box) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

/** Id of the sector (degrees, `center ± span / 2`, any winding) containing `angle`, or null. */
export function findSectorAtAngle(
  angle: number,
  sectors: { id: string; center: number; span: number }[],
): string | null {
  const sector = sectors.find(
    ({ center, span }) => Math.abs(((((angle - center) % 360) + 540) % 360) - 180) <= span / 2,
  );
  return sector?.id ?? null;
}

const boxGap = (a: Box, b: Box) =>
  Math.hypot(Math.max(0, a.x0 - b.x1, b.x0 - a.x1), Math.max(0, a.y0 - b.y1, b.y0 - a.y1));

/** Center of a `width` x `height` box inside `area` that overlaps no obstacle, sampled on a grid:
 * spots passing `prefer` first, then the widest gap to the nearest obstacle (capped at `height`, so
 * "clear enough" ties), then the one closest to the area's center. Null when every spot is blocked. */
// ponytail: fixed 9x9 sampling grid, sample finer if labels visibly miss obvious gaps.
export function pickEmptyLabelSpot(
  area: Box,
  width: number,
  height: number,
  obstacles: Box[],
  prefer: (x: number, y: number) => boolean = () => true,
): { x: number; y: number } | null {
  const STEPS = 9;
  const spanX = area.x1 - area.x0 - width;
  const spanY = area.y1 - area.y0 - height;
  if (spanX < 0 || spanY < 0) return null;
  const centerX = (area.x0 + area.x1) / 2;
  const centerY = (area.y0 + area.y1) / 2;
  let best: { x: number; y: number; score: [number, number, number] } | null = null;
  for (let i = 0; i < STEPS; i++) {
    for (let j = 0; j < STEPS; j++) {
      const x = area.x0 + width / 2 + (spanX * i) / (STEPS - 1);
      const y = area.y0 + height / 2 + (spanY * j) / (STEPS - 1);
      const box = { x0: x - width / 2, x1: x + width / 2, y0: y - height / 2, y1: y + height / 2 };
      if (obstacles.some((obstacle) => boxesOverlap(box, obstacle))) continue;
      const gap = Math.min(height, ...obstacles.map((obstacle) => boxGap(box, obstacle)));
      const score: [number, number, number] = [
        prefer(x, y) ? 1 : 0,
        gap,
        -Math.hypot(x - centerX, y - centerY),
      ];
      const k = best ? score.findIndex((value, index) => value !== best!.score[index]) : 0;
      if (!best || (k >= 0 && score[k] > best.score[k])) best = { x, y, score };
    }
  }
  return best && { x: best.x, y: best.y };
}
