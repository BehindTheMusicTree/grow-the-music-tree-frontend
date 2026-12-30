// Verdict of the missing-tiles batch (#1120), shared by its spec and by the published evidence.
//
// Chrome sometimes counts one missing tile on the first render pass of a pinch, on a tree that did not change, so a
// single gesture cannot decide. The check always measures the same number of gestures (not a retry until green) and
// tolerates at most one missing tile in the whole batch, on a first pass only.
export const TILE_GESTURES = 3;
export const MAX_FIRST_PASS_TILES = 1;

const sum = (counts) => counts.reduce((total, count) => total + count, 0);

/** `gestures` holds the missing-tile count of every render pass, one array per gesture, in pass order. */
export function summarizeTileBatch(gestures) {
  const passes = gestures.flat();
  return {
    gestures: gestures.length,
    renderPasses: passes.length,
    gesturePasses: gestures.map((counts) => counts.length),
    total: sum(passes),
    peak: Math.max(0, ...passes),
    lateTotal: sum(gestures.flatMap((counts) => counts.slice(1))),
    gestureTotals: gestures.map(sum),
  };
}

export const withinTileBudget = ({ total, lateTotal }) => total <= MAX_FIRST_PASS_TILES && lateTotal === 0;
