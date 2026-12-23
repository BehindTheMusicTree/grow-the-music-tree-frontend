import type { Box } from "@behindthemusictree/ui";
import {
  ZOOM_BUTTON_SCALE_STEP,
  ZOOM_MAX_SCALE,
  ZOOM_MIN_SCALE,
  ZOOM_WHEEL_MAX_EXPONENT,
  ZOOM_WHEEL_SCALE_SPEED,
} from "./constants";
import type { GenreTreeViewport } from "./types";

/** `minScale` defaults to ZOOM_MIN_SCALE but accepts an override so manual zoom-out's floor can
 * be relaxed to match a "fit to frame" scale computed for content too large for the static
 * default to reach — see usePanZoom's dynamic min-scale tracking. */
export function clampZoomScale(scale: number, minScale: number = ZOOM_MIN_SCALE): number {
  return Math.min(ZOOM_MAX_SCALE, Math.max(minScale, scale));
}

export interface PanZoomView {
  x: number;
  y: number;
  k: number;
}

export function viewToViewport(view: PanZoomView, width: number, height: number): GenreTreeViewport {
  return { x: (width / 2 - view.x) / view.k, y: (height / 2 - view.y) / view.k, zoom: view.k };
}

export function viewportToView(viewport: GenreTreeViewport, width: number, height: number): PanZoomView {
  return { x: width / 2 - viewport.x * viewport.zoom, y: height / 2 - viewport.y * viewport.zoom, k: viewport.zoom };
}

/** Exponential response to wheel delta so the zoom feels proportional at any current scale —
 * a fixed step would feel abrupt when zoomed far out and sluggish when zoomed far in. The exponent
 * is clamped to ±ZOOM_WHEEL_MAX_EXPONENT so an unusually fast swipe (large |wheelDeltaY| in one
 * event) can't produce a runaway multiplicative jump — see that constant's doc comment. */
export function computeZoomScale(currentScale: number, wheelDeltaY: number, minScale: number = ZOOM_MIN_SCALE): number {
  const exponent = Math.max(
    -ZOOM_WHEEL_MAX_EXPONENT,
    Math.min(ZOOM_WHEEL_MAX_EXPONENT, -wheelDeltaY * ZOOM_WHEEL_SCALE_SPEED),
  );
  return clampZoomScale(currentScale * Math.exp(exponent), minScale);
}

export function computeZoomScaleForButton(currentScale: number, direction: 1 | -1, minScale: number = ZOOM_MIN_SCALE): number {
  return clampZoomScale(currentScale * Math.pow(ZOOM_BUTTON_SCALE_STEP, direction), minScale);
}

/** Cross-browser quantum a physical mouse wheel's deltaY always lands on exact multiples of
 * (a long-documented Firefox/Chrome quirk); trackpad-generated deltaY values essentially never
 * do. Used by classifyWheelEvent below. */
const WHEEL_TICK_DELTA = 4.000244140625;

export interface WheelClassifierState {
  lastTime: number;
  lastType: "wheel" | "trackpad" | null;
  /** True after a gesture's first ambiguous event, whose timeDelta is the gap since the previous
   * gesture rather than a real event rate — the gesture's second event re-decides from its rate. */
  provisional: boolean;
}

export function createWheelClassifierState(): WheelClassifierState {
  return { lastTime: 0, lastType: null, provisional: false };
}

/** Classifies a ctrl+wheel event as a physical mouse wheel (few large, quantized deltaY steps) or
 * a trackpad ctrl+wheel/pinch gesture (many small deltaY events) — adapted from MapLibre/Mapbox
 * GL's scroll-zoom heuristic, so each can get its own response curve instead of sharing one.
 * `state` carries the running classification across a gesture's repeated events and is mutated
 * in place. */
export function classifyWheelEvent(deltaY: number, now: number, state: WheelClassifierState): "wheel" | "trackpad" {
  const timeDelta = now - state.lastTime;
  state.lastTime = now;

  let type: "wheel" | "trackpad";
  if (deltaY !== 0 && deltaY % WHEEL_TICK_DELTA === 0) {
    // Definitely a mouse wheel: this exact quantization essentially never occurs by chance.
    type = "wheel";
  } else if (Math.abs(deltaY) < 4) {
    // Definitely a trackpad: too small to be a real wheel notch.
    type = "trackpad";
  } else if (timeDelta > 400 || !state.lastType || state.provisional) {
    // Infer from delta-per-time — a fast trackpad still moves less per ms than a wheel notch does.
    // A new gesture's first event only gets a provisional guess (see `provisional`), as in
    // MapLibre, which otherwise labels nearly every trackpad scroll "wheel" from its first event.
    type = Math.abs(timeDelta * deltaY) < 200 ? "trackpad" : "wheel";
    state.provisional = timeDelta > 400 || !state.lastType;
  } else {
    // Ambiguous repeat within the same gesture: stay with whatever this gesture already is.
    type = state.lastType;
  }

  state.lastType = type;
  return type;
}

/** Radial renderers expose natural dot/label envelopes separately from zoom-dependent
 * label placement. Cartesian cards and labels keep their existing tight-content measurement.
 * Toolbar clearance and SVG canvas dimensions are never part of the fitted content. */
export const TREE_CONTENT_SELECTOR = ".gtv-node-rect, .gtv-node-dot, text.gtv-node-label:not([data-gtv-radial-label]), .gtv-radial-fit-bounds, .gtv-link";

/** Collects the tight-content elements (see TREE_CONTENT_SELECTOR) under `container`, ready to
 * pass into usePanZoom's fitToFrame. */
export function queryTreeContentElements(container: Element | null | undefined): Element[] {
  if (!container) return [];
  return Array.from(container.querySelectorAll(TREE_CONTENT_SELECTOR));
}

/** Scale that fits `contentWidth`×`contentHeight` inside `viewportWidth`×`viewportHeight` with
 * `padding` px of clearance on every side, picking whichever dimension is more constraining.
 * Capped at 1 (never zooms in past the tree's natural size), not just `ZOOM_MAX_SCALE`: content is
 * measured from `TREE_CONTENT_SELECTOR` alone, excluding the ACTIONS_OVERLAY_WIDTH/HEIGHT space
 * the layout reserves for toolbars/menus. That reserved space scales together with the tree
 * under the shared zoom transform, so scaling past 1 would inflate it past the fixed-px `padding`
 * and clip an edge node's toolbar/menu against the viewport. At scale ≤ 1 the layout's own reserved
 * space is never exceeded, so clipping can't happen. This deliberately ignores `ZOOM_MIN_SCALE`:
 * capping it there would make the button lie about "fitting" content too large to fit at that
 * static floor, rendering it too big for the viewport while still centering on the full (larger)
 * bounding box, cropping content. usePanZoom instead relaxes its own interactive floor to match,
 * so manual zoom-out can always reach at least as far out as this computes. */
export function computeFitScale(
  contentWidth: number,
  contentHeight: number,
  viewportWidth: number,
  viewportHeight: number,
  padding: number,
): number {
  return Math.min(
    1,
    ZOOM_MAX_SCALE,
    (viewportWidth - padding * 2) / contentWidth,
    (viewportHeight - padding * 2) / contentHeight,
  );
}

export function computeFitFrame(
  content: Box,
  viewportWidth: number,
  viewportHeight: number,
  padding: number,
  labelBoundsAtScale?: (scale: number) => Box | undefined,
): { scale: number; bounds: Box } {
  const fitScale = (bounds: Box) =>
    computeFitScale(bounds.x1 - bounds.x0, bounds.y1 - bounds.y0, viewportWidth, viewportHeight, padding);

  let scale = fitScale(content);
  let bounds = content;
  if (labelBoundsAtScale) {
    // Zoom can change which labels are visible and where they sit. Start from the same
    // geometry on every fit, and recompute placements after each reduction.
    // A fixed-size label may be wider than the available space at every zoom.
    // Bound the extra zoom-out so collision boxes cannot grow without limit.
    const minScale = Math.min(scale, ZOOM_MIN_SCALE) / 2;
    const maxAttempts = 12;
    const available = { w: viewportWidth - padding * 2, h: viewportHeight - padding * 2 };
    let prior: FitSample | undefined;
    // A jump predicted from two measurements is verified by the next measurement; if it does not
    // fit, or fits with slack, the search resumes from the ordinary step without predicting again.
    let speculative: { scale: number; fallback: number } | undefined;
    let predicting = true;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      const labels = labelBoundsAtScale(scale);
      bounds = labels ? {
        x0: Math.min(content.x0, labels.x0),
        y0: Math.min(content.y0, labels.y0),
        x1: Math.max(content.x1, labels.x1),
        y1: Math.max(content.y1, labels.y1),
      } : content;
      const next = Math.max(minScale, fitScale(bounds));
      if (speculative) {
        const { scale: guessed, fallback } = speculative;
        speculative = undefined;
        predicting = false;
        if (next >= guessed * 0.999 && next <= guessed * 1.01) break;
        scale = next > guessed * 1.01 ? fallback : next;
        continue;
      }
      if (next >= scale * 0.999 || attempt === maxAttempts) break;
      const sample: FitSample = { scale, w: bounds.x1 - bounds.x0, h: bounds.y1 - bounds.y0 };
      const predicted = predicting && prior && attempt < maxAttempts - 1
        ? predictFitScale(prior, sample, available)
        : undefined;
      prior = sample;
      if (predicted !== undefined && predicted >= Math.max(minScale, next / 2) && predicted < next) {
        speculative = { scale: predicted, fallback: next };
        scale = predicted;
      } else {
        scale = next;
      }
    }
  }
  return { scale, bounds };
}

type FitSample = { scale: number; w: number; h: number };

/** Fixed-size label overhang makes each axis extent `A + B / s` in content units, so the screen
 * extent `(A + B / s) * s` is linear in `s`. Two measurements determine A and B per axis, and the
 * scale at which the screen extent equals the available size follows from that. Returns undefined
 * when the samples cannot describe a shrinking fit. */
function predictFitScale(a: FitSample, b: FitSample, available: { w: number; h: number }): number | undefined {
  if (!(b.scale < a.scale)) return undefined;
  const axis = (ea: number, eb: number, avail: number) => {
    const B = (eb - ea) / (1 / b.scale - 1 / a.scale);
    const A = eb - B / b.scale;
    return A > 0 ? (avail - B) / A : Infinity;
  };
  const predicted = Math.min(axis(a.w, b.w, available.w), axis(a.h, b.h, available.h));
  return Number.isFinite(predicted) && predicted > 0 ? predicted : undefined;
}
