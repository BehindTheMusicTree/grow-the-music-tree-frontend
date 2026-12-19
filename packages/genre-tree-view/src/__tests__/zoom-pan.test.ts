import { describe, expect, it } from "vitest";
import {
  clampZoomScale,
  classifyWheelEvent,
  computeFitFrame,
  computeFitScale,
  computeZoomScale,
  computeZoomScaleForButton,
  createWheelClassifierState,
  queryTreeContentElements,
  viewToViewport,
  viewportToView,
} from "../zoom-pan";
import { ZOOM_MAX_SCALE, ZOOM_MIN_SCALE } from "../constants";

describe("clampZoomScale", () => {
  it("passes through values already within bounds", () => {
    expect(clampZoomScale(1)).toBe(1);
  });

  it("clamps below the minimum", () => {
    expect(clampZoomScale(ZOOM_MIN_SCALE - 1)).toBe(ZOOM_MIN_SCALE);
  });

  it("clamps above the maximum", () => {
    expect(clampZoomScale(ZOOM_MAX_SCALE + 1)).toBe(ZOOM_MAX_SCALE);
  });

  it("clamps below a caller-supplied minScale instead of ZOOM_MIN_SCALE", () => {
    const minScale = ZOOM_MIN_SCALE / 10;
    expect(clampZoomScale(minScale / 2, minScale)).toBe(minScale);
    expect(clampZoomScale(ZOOM_MIN_SCALE / 2, minScale)).toBe(ZOOM_MIN_SCALE / 2);
  });
});

describe("computeZoomScale", () => {
  it("returns the same scale for a zero delta", () => {
    expect(computeZoomScale(1, 0)).toBe(1);
  });

  it("increases scale for a negative deltaY (zoom in)", () => {
    expect(computeZoomScale(1, -100)).toBeGreaterThan(1);
  });

  it("decreases scale for a positive deltaY (zoom out)", () => {
    expect(computeZoomScale(1, 100)).toBeLessThan(1);
  });

  it("clamps the result to the configured bounds", () => {
    expect(computeZoomScale(ZOOM_MAX_SCALE, -10000)).toBe(ZOOM_MAX_SCALE);
    expect(computeZoomScale(ZOOM_MIN_SCALE, 10000)).toBe(ZOOM_MIN_SCALE);
  });

  it("clamps below a caller-supplied minScale instead of ZOOM_MIN_SCALE", () => {
    // minScale set just above what one exponent-capped event can reach from ZOOM_MIN_SCALE (see
    // ZOOM_WHEEL_MAX_EXPONENT), so the clamp — not the cap — is what's under test here.
    const minScale = ZOOM_MIN_SCALE * 0.8;
    expect(computeZoomScale(ZOOM_MIN_SCALE, 10000, minScale)).toBe(minScale);
  });

  it("saturates the per-event ratio for an unusually fast swipe instead of scaling it further", () => {
    // Both deltas are far past the exponent cap (see ZOOM_WHEEL_MAX_EXPONENT) — an even faster
    // swipe must not zoom any more than a moderately fast one already at the cap.
    expect(computeZoomScale(1, -1000)).toBeCloseTo(computeZoomScale(1, -50));
    expect(computeZoomScale(1, 1000)).toBeCloseTo(computeZoomScale(1, 50));
  });
});

describe("computeZoomScaleForButton", () => {
  it("increases scale for direction 1 (zoom in)", () => {
    expect(computeZoomScaleForButton(1, 1)).toBeGreaterThan(1);
  });

  it("decreases scale for direction -1 (zoom out)", () => {
    expect(computeZoomScaleForButton(1, -1)).toBeLessThan(1);
  });

  it("is the inverse of itself across a round trip", () => {
    const zoomedIn = computeZoomScaleForButton(1, 1);
    expect(computeZoomScaleForButton(zoomedIn, -1)).toBeCloseTo(1);
  });

  it("clamps the result to the configured bounds", () => {
    expect(computeZoomScaleForButton(ZOOM_MAX_SCALE, 1)).toBe(ZOOM_MAX_SCALE);
    expect(computeZoomScaleForButton(ZOOM_MIN_SCALE, -1)).toBe(ZOOM_MIN_SCALE);
  });

  it("clamps below a caller-supplied minScale instead of ZOOM_MIN_SCALE", () => {
    const minScale = ZOOM_MIN_SCALE / 10;
    expect(computeZoomScaleForButton(minScale / 100, -1, minScale)).toBe(minScale);
  });
});

describe("classifyWheelEvent", () => {
  it("classifies a deltaY exactly quantized to the wheel tick as 'wheel'", () => {
    const state = createWheelClassifierState();
    expect(classifyWheelEvent(4.000244140625 * 3, 0, state)).toBe("wheel");
  });

  it("classifies a very small deltaY as 'trackpad'", () => {
    const state = createWheelClassifierState();
    expect(classifyWheelEvent(1, 0, state)).toBe("trackpad");
  });

  it("infers 'trackpad' for a new gesture with small delta-per-time", () => {
    const state = createWheelClassifierState();
    expect(classifyWheelEvent(5, 0, state)).toBe("trackpad");
  });

  it("infers 'wheel' for a new gesture with large delta-per-time", () => {
    const state = createWheelClassifierState();
    expect(classifyWheelEvent(500, 1000, state)).toBe("wheel");
  });

  it("sticks with the gesture's established type on an ambiguous repeat", () => {
    const state = createWheelClassifierState();
    expect(classifyWheelEvent(5, 0, state)).toBe("trackpad");
    expect(classifyWheelEvent(5, 10, state)).toBe("trackpad");
  });

  it("re-decides a new gesture's provisional first event from the second event's rate", () => {
    const state = createWheelClassifierState();
    expect(classifyWheelEvent(10, 1000, state)).toBe("wheel");
    expect(classifyWheelEvent(10, 1010, state)).toBe("trackpad");
    expect(classifyWheelEvent(10, 1100, state)).toBe("trackpad");
  });

  it("resets classification after a 400ms+ gap (new gesture) instead of sticking with the old type", () => {
    const state = createWheelClassifierState();
    expect(classifyWheelEvent(5, 0, state)).toBe("trackpad");
    expect(classifyWheelEvent(500, 1000, state)).toBe("wheel");
  });
});

describe("computeFitScale", () => {
  it("picks width as the constraining dimension when it fits less tightly", () => {
    // scaleX = 500/800 = 0.625, scaleY = 1000/200 = 5 — width wins. Kept below 1 so the scale=1
    // cap doesn't mask which dimension actually won.
    expect(computeFitScale(800, 200, 500, 1000, 0)).toBeCloseTo(0.625);
  });

  it("picks height as the constraining dimension when it fits less tightly", () => {
    // scaleX = 1000/200 = 5, scaleY = 500/800 = 0.625 — height wins. Kept below 1 so the scale=1
    // cap doesn't mask which dimension actually won.
    expect(computeFitScale(200, 800, 1000, 500, 0)).toBeCloseTo(0.625);
  });

  it("shrinks the effective viewport by padding on every side", () => {
    expect(computeFitScale(300, 300, 200, 200, 0)).toBeCloseTo(0.667, 2);
    expect(computeFitScale(300, 300, 200, 200, 50)).toBeCloseTo(0.333, 2);
  });

  it("caps at 1 — never zooms in past the tree's natural size", () => {
    // Content far smaller than the viewport would compute a scale > 1 (and even > ZOOM_MAX_SCALE)
    // if left unbounded; capping at 1 avoids inflating the toolbar/menu clearance the layout
    // reserves at natural size past what the fixed-px padding can still contain.
    expect(computeFitScale(1, 1, 1000, 1000, 0)).toBe(1);
  });

  it("clamps only the upper bound, never the lower one", () => {
    // Content far larger than the viewport must shrink below ZOOM_MIN_SCALE to actually fit —
    // clamping it at ZOOM_MIN_SCALE here would render content too big for the viewport while
    // still centering on the full bounding box, cropping it instead of fitting it.
    expect(computeFitScale(10000, 10000, 100, 100, 0)).toBeLessThan(ZOOM_MIN_SCALE);
    expect(computeFitScale(10000, 10000, 100, 100, 0)).toBeCloseTo(0.01);
  });
});

describe("queryTreeContentElements", () => {
  it("returns an empty array when the container is null or undefined", () => {
    expect(queryTreeContentElements(null)).toEqual([]);
    expect(queryTreeContentElements(undefined)).toEqual([]);
  });

  it("collects nodes and links matching TREE_CONTENT_SELECTOR under the container", () => {
    const container = document.createElement("div");
    container.innerHTML = `
      <div class="gtv-node-rect"></div>
      <div class="gtv-link"></div>
      <div class="gtv-hover-hit-area"></div>
    `;
    expect(queryTreeContentElements(container)).toHaveLength(2);
  });
});

describe("radial fit content", () => {
  it("uses natural envelopes and preserves Cartesian labels instead of measuring radial display labels", () => {
    const container = document.createElement("div");
    container.innerHTML = `<svg>
      <rect class="gtv-radial-fit-bounds" />
      <circle class="gtv-node-dot" />
      <text class="gtv-node-label" data-gtv-radial-label="">Radial</text>
      <text class="gtv-node-label">Cartesian</text>
    </svg>`;
    const content = queryTreeContentElements(container);
    expect(content).toHaveLength(3);
    expect(content.map((element) => element.textContent)).toEqual(["", "", "Cartesian"]);
  });
});

describe("viewToViewport / viewportToView", () => {
  it("maps the viewport center to the content-space point shown there", () => {
    expect(viewToViewport({ x: 400, y: 225, k: 0.5 }, 1200, 750)).toEqual({ x: 400, y: 300, zoom: 0.5 });
  });

  it("round-trips a view", () => {
    const view = { x: -137.5, y: 62.25, k: 1.6 };
    const viewport = viewToViewport(view, 900, 600);
    const back = viewportToView(viewport, 900, 600);
    expect(back.x).toBeCloseTo(view.x);
    expect(back.y).toBeCloseTo(view.y);
    expect(back.k).toBe(view.k);
  });

  it("lands on the same content point in a differently sized viewport", () => {
    const viewport = { x: 400, y: 300, zoom: 2 };
    const view = viewportToView(viewport, 600, 400);
    expect((600 / 2 - view.x) / view.k).toBe(400);
    expect((400 / 2 - view.y) / view.k).toBe(300);
  });
});


describe("computeFitFrame", () => {
  it("centers fixed screen-size label overhang at the fitted scale", () => {
    const content = { x0: 0, y0: 0, x1: 1000, y1: 1000 };
    const { scale, bounds } = computeFitFrame(content, 320, 400, 40, (zoom) => ({
      x0: 900,
      y0: 450,
      x1: 900 + 120 / zoom,
      y1: 550,
    }));
    expect(scale).toBeLessThan(0.24);
    expect((bounds.x1 - bounds.x0) * scale).toBeLessThanOrEqual(240.24);
    expect(bounds.x1).toBeCloseTo(900 + 120 / scale);
  });

  it("fits the fixed geometry when there are no placed zoom-dependent labels", () => {
    const content = { x0: 10, y0: 20, x1: 1010, y1: 1020 };
    expect(computeFitFrame(content, 320, 400, 40, () => undefined)).toEqual({
      scale: 0.24,
      bounds: content,
    });
  });

  it("converges on a width-limited fixed-size label in a few label layouts", () => {
    const content = { x0: 0, y0: 0, x1: 1000, y1: 1000 };
    let calls = 0;
    const { scale, bounds } = computeFitFrame(content, 320, 400, 40, (zoom) => {
      calls++;
      return { x0: 900, y0: 450, x1: 900 + 120 / zoom, y1: 550 };
    });
    // Exact solution: (900 + 120 / s) * s = 240, so s = 120 / 900.
    expect(calls).toBeLessThanOrEqual(4);
    expect(scale).toBeCloseTo(120 / 900, 3);
    expect((bounds.x1 - bounds.x0) * scale).toBeLessThanOrEqual(240.24);
  });

  it("keeps the fitted label inside the viewport when a label appears only at some zooms", () => {
    const content = { x0: 0, y0: 0, x1: 1000, y1: 1000 };
    // Zoomed out below 0.2 the label is hidden; above it, the same fixed-size label overhangs.
    const labelAt = (zoom: number) =>
      zoom >= 0.2 ? { x0: 900, y0: 450, x1: 900 + 120 / zoom, y1: 550 } : undefined;
    const { scale, bounds } = computeFitFrame(content, 320, 400, 40, labelAt);
    const shown = labelAt(scale);
    const right = shown ? shown.x1 : content.x1;
    expect(Math.max(content.x1, right) * scale).toBeLessThanOrEqual(240.24);
    expect(bounds.x1).toBeCloseTo(Math.max(content.x1, right));
  });

  it("fits a label that overhangs vertically, not only horizontally", () => {
    const content = { x0: 0, y0: 0, x1: 1000, y1: 1000 };
    const { scale, bounds } = computeFitFrame(content, 400, 320, 40, (zoom) => ({
      x0: 450,
      y0: 900,
      x1: 550,
      y1: 900 + 120 / zoom,
    }));
    expect((bounds.y1 - bounds.y0) * scale).toBeLessThanOrEqual(240.24);
    expect(scale).toBeCloseTo(120 / 900, 3);
  });

  it("bounds zoom-out when a fixed-size label cannot fit at any scale", () => {
    const content = { x0: 0, y0: 0, x1: 1000, y1: 1000 };
    const scales: number[] = [];
    const { scale } = computeFitFrame(content, 120, 400, 40, (zoom) => {
      scales.push(zoom);
      return { x0: 500, y0: 500, x1: 500 + 126 / zoom, y1: 550 };
    });
    expect(scale).toBeGreaterThanOrEqual(0.02);
    expect(Math.min(...scales)).toBe(scale);
  });

  // Label overhang that is linear in 1/zoom predicts the fit exactly, so the speculative guess is
  // accepted. These labels bend away from that model, so the guess must be verified and corrected.
  it.each([
    ["a label that grows faster than 1/zoom below the first fit", (zoom: number) => 120 / zoom + 400 * Math.max(0, 0.5 - zoom)],
    ["a label that grows far faster than 1/zoom near the bottom of the search", (zoom: number) => 120 / zoom + 3000 * Math.max(0, 0.3 - zoom)],
    ["a label that is hidden once zoom drops below the predicted scale", (zoom: number) => (zoom >= 0.15 ? 120 / zoom : 0)],
    ["a label that grows slower than 1/zoom near the bottom of the search", (zoom: number) => 120 / zoom - 100 * Math.max(0, 0.3 - zoom)],
  ])("fits %s inside the viewport", (_name, overhang) => {
    const content = { x0: 0, y0: 0, x1: 1000, y1: 1000 };
    let calls = 0;
    const labelAt = (zoom: number) => {
      calls++;
      const width = overhang(zoom);
      return width > 0 ? { x0: 900, y0: 450, x1: 900 + width, y1: 550 } : undefined;
    };
    const { scale, bounds } = computeFitFrame(content, 320, 400, 40, labelAt);
    expect(scale).toBeGreaterThan(0);
    expect(scale).toBeLessThanOrEqual(0.24);
    // The search stops at its attempt cap, which can leave the steepest label up to 1% over the fit.
    expect((bounds.x1 - bounds.x0) * scale).toBeLessThanOrEqual(240 * 1.01);
    expect(calls).toBeLessThanOrEqual(12);
  });
});
