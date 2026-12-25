import { useCallback, useRef, type RefObject } from "react";
import * as d3 from "d3";

import type { ItemCountRange } from "./constants";
import { createRadialLabelBoundsMeasurer } from "./pop-core-radial-layout";
import type { PanZoomView } from "./use-pan-zoom";

type LabelBoundsAtScale = ReturnType<ReturnType<typeof createRadialLabelBoundsMeasurer>>;

/** `usePanZoom`'s `createFitLabels` for the radial content drawn in the first `g` of `svgRef`. */
export function useFitLabels(svgRef: RefObject<SVGSVGElement | null>, itemCountRange: ItemCountRange) {
  const cache = useRef(new WeakMap<SVGGElement, Map<string, LabelBoundsAtScale>>());
  return useCallback(
    (view: PanZoomView, viewport: DOMRect) => {
      const origin = svgRef.current?.querySelector<SVGGElement>(":scope > g");
      const matrix = origin?.getScreenCTM?.();
      if (!origin || !matrix) return undefined;
      // The owners are read once per fit solve, and only if a scale misses the cache below.
      let measure: ((scale: number) => LabelBoundsAtScale) | undefined;
      return (scale: number) => {
        // The origin is replaced whenever the label layout changes. Round away subpixel DOM
        // measurement noise so a settled pan can reuse the previous fit's candidate placements.
        let byScale = cache.current.get(origin);
        if (!byScale) {
          byScale = new Map();
          cache.current.set(origin, byScale);
        }
        const key = scale.toPrecision(6);
        if (!byScale.has(key)) {
          if (byScale.size >= 32) byScale.clear();
          measure ??= createRadialLabelBoundsMeasurer(d3, origin, itemCountRange);
          byScale.set(key, measure(scale));
        }
        const bounds = byScale.get(key);
        if (!bounds) return undefined;
        const x = (matrix.e - viewport.left - view.x) / view.k;
        const y = (matrix.f - viewport.top - view.y) / view.k;
        return { x0: x + bounds.x0, y0: y + bounds.y0, x1: x + bounds.x1, y1: y + bounds.y1 };
      };
    },
    [svgRef, itemCountRange],
  );
}
