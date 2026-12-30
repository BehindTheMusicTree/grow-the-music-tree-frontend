// Verdict of the missing-tiles batch (#1120), shared by its spec and by the published evidence.
//
// The check always measures the same number of gestures (not a retry until green), and any missing tile on any render
// pass of any of them fails it.
export const TILE_GESTURES = 3;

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

export const hasNoMissingTiles = ({ total }) => total === 0;
