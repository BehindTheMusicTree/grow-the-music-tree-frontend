import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { ObscuredInset } from "../types";
import { usePanZoom } from "../use-pan-zoom";
import { DEFAULT_VIEWPORT_CENTER_GUARD_MS, DOUBLE_CLICK_DELAY_MS, DOUBLE_TAP_MAX_DISTANCE_PX, DOUBLE_TAP_MAX_TAP_MS, PAN_MIN_VISIBLE_PX, PAN_ZOOM_SETTLE_MS, ZOOM_FIT_PADDING, ZOOM_MAX_SCALE, ZOOM_MIN_SCALE, ZOOM_PINCH_SCALE_SPEED } from "../constants";
import { computeFitScale } from "../zoom-pan";

const WHEEL_TICK_DELTA = 4.000244140625;

function nullRef() {
  return { current: null };
}

const noStage = { current: null };

const settle = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, PAN_ZOOM_SETTLE_MS + 20));
  });

// Resolves after the frame the hook already scheduled, so its stage write has landed.
const nextFrame = () =>
  act(async () => {
    await new Promise((resolve) => requestAnimationFrame(resolve));
  });

// Drag/pinch state only commits on pointerup, so mid-gesture assertions read the stage transform.
const liveView = (stage: HTMLElement) => {
  if (stage.style.transform === "") return { panX: 0, panY: 0, zoomScale: 1 };
  const match = /translate\((.+)px, (.+)px\) scale\((.+)\)/.exec(stage.style.transform);
  if (!match) throw new Error(`unexpected stage transform: "${stage.style.transform}"`);
  return { panX: Number(match[1]), panY: Number(match[2]), zoomScale: Number(match[3]) };
};

describe("usePanZoom", () => {
  it("resolves a deferred selection against the replacement DOM node after reveal", async () => {
    let width = 0;
    const viewport = document.createElement("div");
    viewport.getBoundingClientRect = () => ({ left: 0, top: 0, width, height: 800 }) as DOMRect;
    const content = document.createElement("div");
    content.getBoundingClientRect = () => ({ left: 0, top: 0, right: 2000, bottom: 1600, width: 2000, height: 1600 }) as DOMRect;
    const oldNode = document.createElement("div");
    oldNode.id = "selected";
    viewport.append(oldNode);
    const { result } = renderHook(() => usePanZoom({ current: viewport }, undefined, noStage, { frameKey: "home", selectedNodeId: "a" }));
    act(() => result.current.centerOnElement(oldNode, 1, true));
    const replacement = document.createElement("div");
    replacement.id = "selected";
    replacement.getBoundingClientRect = () => ({ left: 200, top: 100, width: 20, height: 20 }) as DOMRect;
    oldNode.replaceWith(replacement);
    width = 1000;
    await act(async () => {
      result.current.fitToFrame([content], { silent: true });
      await new Promise((resolve) => setTimeout(resolve, 700));
    });
    expect(result.current.panX).toBeCloseTo(290);
    expect(result.current.panY).toBeCloseTo(290);
  });
  it("waits for target geometry and lets user input supersede pending restoration", () => {
    const viewport = document.createElement("div");
    viewport.getBoundingClientRect = () => ({ left: 0, top: 0, width: 1000, height: 800 }) as DOMRect;
    const content = document.createElement("div");
    content.getBoundingClientRect = () => ({ left: 0, top: 0, right: 2000, bottom: 1600, width: 2000, height: 1600 }) as DOMRect;
    const ref = { current: viewport };
    const { result, rerender } = renderHook(({ frame, revision }) => usePanZoom(ref, undefined, noStage, {
      frameKey: frame, selectedNodeId: "a",
      viewportRestore: { revision, viewport: { x: 20, y: 30, zoom: 2 } },
    }), { initialProps: { frame: "home", revision: 1 } });
    expect(result.current.zoomScale).toBe(1);
    act(() => { expect(result.current.fitToFrame([], { silent: true })).toBe(false); });
    act(() => { expect(result.current.fitToFrame([content], { silent: true })).toBe(true); });
    expect(result.current.zoomScale).toBe(2);
    rerender({ frame: "focus", revision: 2 });
    act(() => result.current.zoomOut());
    const userZoom = result.current.zoomScale;
    act(() => result.current.fitToFrame([content], { silent: true }));
    expect(result.current.zoomScale).toBe(userZoom);
  });
  it("preserves a restored viewport when a focus frame finishes drawing late", () => {
    const clock = vi.spyOn(performance, "now").mockReturnValue(0);
    try {
      const viewport = document.createElement("div");
      const content = document.createElement("div");
      viewport.getBoundingClientRect = () => ({ left: 0, top: 0, width: 1000, height: 800 }) as DOMRect;
      content.getBoundingClientRect = () =>
        ({ left: 0, top: 0, right: 2000, bottom: 1600, width: 2000, height: 1600 }) as DOMRect;
      const { result } = renderHook(() => usePanZoom({ current: viewport }, undefined, noStage, {
        viewportRestore: { revision: 1, viewport: { x: 20, y: 30, zoom: 2 } },
      }));
      act(() => result.current.fitToFrame([content], { silent: true }));
      const restored = { x: result.current.panX, y: result.current.panY, zoom: result.current.zoomScale };
      expect(restored.zoom).toBe(2);
      clock.mockReturnValue(2000);
      act(() => result.current.fitToFrame([content], { silent: true }));
      expect({ x: result.current.panX, y: result.current.panY, zoom: result.current.zoomScale }).toEqual(restored);
    } finally {
      clock.mockRestore();
    }
  });
  it("applies a pending restoration when a hidden viewport becomes measurable", () => {
    let width = 0;
    let notifyResize = () => {};
    const original = global.ResizeObserver;
    global.ResizeObserver = vi.fn().mockImplementation(function (callback) {
      notifyResize = callback;
      return { observe: vi.fn(), disconnect: vi.fn() };
    }) as unknown as typeof ResizeObserver;
    const viewport = document.createElement("div");
    viewport.getBoundingClientRect = () => ({ left: 0, top: 0, width, height: 400 }) as DOMRect;
    const content = document.createElement("div");
    content.getBoundingClientRect = () => ({ left: 0, top: 0, right: 1000, bottom: 800, width: 1000, height: 800 }) as DOMRect;
    const onViewportChange = vi.fn();
    const { result, unmount } = renderHook(() => usePanZoom({ current: viewport }, undefined, noStage, {
      viewportRestore: { revision: 1, viewport: { x: 20, y: 30, zoom: 2 } }, onViewportChange,
    }));
    act(() => { result.current.fitToFrame([content], { silent: true }); });
    expect(result.current.zoomScale).toBe(1);
    width = 500;
    act(() => notifyResize());
    expect(result.current.panX).toBe(210);
    expect(result.current.zoomScale).toBe(2);
    expect(onViewportChange).not.toHaveBeenCalled();
    unmount();
    global.ResizeObserver = original;
  });
  it("restores a viewport silently when its revision changes", () => {
    const viewport = document.createElement("div");
    viewport.getBoundingClientRect = () => ({ left: 0, top: 0, width: 500, height: 400 }) as DOMRect;
    const content = document.createElement("div");
    content.getBoundingClientRect = () => ({ left: 0, top: 0, right: 1000, bottom: 800, width: 1000, height: 800 }) as DOMRect;
    const onViewportChange = vi.fn();
    const ref = { current: viewport };
    const { result, rerender } = renderHook(
      ({ revision }: { revision: number }) => usePanZoom(ref, undefined, noStage, {
        viewportRestore: { revision, viewport: { x: 20, y: 30, zoom: 2 } }, onViewportChange,
      }),
      { initialProps: { revision: 1 } },
    );
    act(() => { result.current.fitToFrame([content], { silent: true }); });
    expect(result.current.zoomScale).toBe(2);
    expect(result.current.panX).toBe(210);
    expect(result.current.panY).toBe(140);
    expect(onViewportChange).not.toHaveBeenCalled();
    rerender({ revision: 2 });
    expect(onViewportChange).not.toHaveBeenCalled();
  });
  it("zoomIn/zoomOut/fitToFrame no-op when the viewport ref isn't attached to a DOM node", () => {
    const { result } = renderHook(() => usePanZoom(nullRef(), undefined, noStage));

    act(() => {
      result.current.zoomIn();
      result.current.zoomOut();
      result.current.fitToFrame([document.createElement("div")]);
    });

    expect(result.current.zoomScale).toBe(1);
    expect(result.current.panX).toBe(0);
    expect(result.current.panY).toBe(0);
  });

  it("fitToFrame no-ops when given no elements", () => {
    const viewport = document.createElement("div");
    document.body.appendChild(viewport);
    const { result } = renderHook(() => usePanZoom({ current: viewport }, undefined, noStage));

    act(() => {
      result.current.fitToFrame([null, undefined]);
    });

    expect(result.current.zoomScale).toBe(1);
    document.body.removeChild(viewport);
  });

  it("fitToFrame no-ops when the measured content has zero width/height", () => {
    const viewport = document.createElement("div");
    const content = document.createElement("div");
    document.body.appendChild(viewport);
    document.body.appendChild(content);
    viewport.getBoundingClientRect = () =>
      ({ left: 0, top: 0, right: 500, bottom: 500, width: 500, height: 500 }) as DOMRect;
    content.getBoundingClientRect = () => ({ left: 10, top: 10, right: 10, bottom: 10, width: 0, height: 0 }) as DOMRect;
    const { result } = renderHook(() => usePanZoom({ current: viewport }, undefined, noStage));

    act(() => {
      result.current.fitToFrame([content]);
    });

    expect(result.current.zoomScale).toBe(1);
    document.body.removeChild(viewport);
    document.body.removeChild(content);
  });

  it("fitToFrame no-ops when the viewport is too small to hold ZOOM_FIT_PADDING on both sides", () => {
    const viewport = document.createElement("div");
    const content = document.createElement("div");
    document.body.appendChild(viewport);
    document.body.appendChild(content);
    const collapsedSize = ZOOM_FIT_PADDING * 2 - 1;
    viewport.getBoundingClientRect = () =>
      ({ left: 0, top: 0, right: collapsedSize, bottom: collapsedSize, width: collapsedSize, height: collapsedSize }) as DOMRect;
    content.getBoundingClientRect = () =>
      ({ left: 0, top: 0, right: 500, bottom: 500, width: 500, height: 500 }) as DOMRect;
    const { result } = renderHook(() => usePanZoom({ current: viewport }, undefined, noStage));

    act(() => {
      result.current.fitToFrame([content]);
    });

    expect(result.current.zoomScale).toBe(1);
    expect(result.current.panX).toBe(0);
    expect(result.current.panY).toBe(0);
    document.body.removeChild(viewport);
    document.body.removeChild(content);
  });

  it("fitToFrame's computed transform contains the full measured content bounding box, uncropped", () => {
    const viewport = document.createElement("div");
    const content = document.createElement("div");
    document.body.appendChild(viewport);
    document.body.appendChild(content);
    // Content (3000x4000) is far larger than the viewport (1200x750), mirroring a tall/wide tree
    // rendered inside a fixed-size frame smaller than its own unscaled extent.
    viewport.getBoundingClientRect = () =>
      ({ left: 0, top: 0, right: 1200, bottom: 750, width: 1200, height: 750 }) as DOMRect;
    content.getBoundingClientRect = () =>
      ({ left: 0, top: 0, right: 3000, bottom: 4000, width: 3000, height: 4000 }) as DOMRect;
    const { result } = renderHook(() => usePanZoom({ current: viewport }, undefined, noStage));

    act(() => {
      result.current.fitToFrame([content]);
    });

    const { panX, panY, zoomScale } = result.current;
    const screenLeft = panX;
    const screenTop = panY;
    const screenRight = panX + 3000 * zoomScale;
    const screenBottom = panY + 4000 * zoomScale;

    // Full content bounding box must land entirely inside the viewport — no node/edge clipped.
    expect(screenLeft).toBeGreaterThanOrEqual(0);
    expect(screenTop).toBeGreaterThanOrEqual(0);
    expect(screenRight).toBeLessThanOrEqual(1200);
    expect(screenBottom).toBeLessThanOrEqual(750);

    // Height is the binding constraint here, so the fitted content should sit right up against
    // ZOOM_FIT_PADDING vertically (not shrunk far more than necessary, which would also indicate
    // a wrong viewport measurement).
    expect(screenTop).toBeCloseTo(ZOOM_FIT_PADDING, 0);
    expect(750 - screenBottom).toBeCloseTo(ZOOM_FIT_PADDING, 0);

    document.body.removeChild(viewport);
    document.body.removeChild(content);
  });

  it("relaxes manual zoom-out's floor to match a fitToFrame scale below ZOOM_MIN_SCALE", () => {
    const viewport = document.createElement("div");
    const content = document.createElement("div");
    document.body.appendChild(viewport);
    document.body.appendChild(content);
    viewport.getBoundingClientRect = () =>
      ({ left: 0, top: 0, right: 100, bottom: 100, width: 100, height: 100 }) as DOMRect;
    // Content large enough that computeFitScale must go well below ZOOM_MIN_SCALE to fit it.
    content.getBoundingClientRect = () =>
      ({ left: 0, top: 0, right: 100000, bottom: 100000, width: 100000, height: 100000 }) as DOMRect;
    const expectedFitScale = computeFitScale(100000, 100000, 100, 100, ZOOM_FIT_PADDING);
    expect(expectedFitScale).toBeLessThan(ZOOM_MIN_SCALE);

    const { result } = renderHook(() => usePanZoom({ current: viewport }, undefined, noStage));

    act(() => {
      result.current.fitToFrame([content]);
    });
    expect(result.current.zoomScale).toBeCloseTo(expectedFitScale);

    // Zoom back in above the static floor, then confirm manual zoom-out can walk back down past
    // ZOOM_MIN_SCALE instead of bottoming out there — i.e. it can reach at least as far out as
    // fitToFrame already did.
    for (let i = 0; i < 100 && result.current.zoomScale <= ZOOM_MIN_SCALE; i++) {
      act(() => result.current.zoomIn());
    }
    expect(result.current.zoomScale).toBeGreaterThan(ZOOM_MIN_SCALE);

    for (let i = 0; i < 200 && result.current.canZoomOut; i++) {
      act(() => result.current.zoomOut());
    }
    expect(result.current.zoomScale).toBeLessThan(ZOOM_MIN_SCALE);

    document.body.removeChild(viewport);
    document.body.removeChild(content);
  });

  it("applies a trackpad-classified ctrl+wheel event to the zoom scale instantly, with no animation delay", async () => {
    const viewport = document.createElement("div");
    document.body.appendChild(viewport);
    viewport.getBoundingClientRect = () => ({ left: 0, top: 0, right: 1200, bottom: 750, width: 1200, height: 750 }) as DOMRect;
    const { result } = renderHook(() => usePanZoom({ current: viewport }, undefined, noStage));

    act(() => {
      // abs(deltaY) < 4 is unambiguously "trackpad" regardless of event timing (see
      // classifyWheelEvent in zoom-pan.ts).
      viewport.dispatchEvent(new WheelEvent("wheel", { ctrlKey: true, deltaY: -2, clientX: 50, clientY: 50, bubbles: true }));
    });

    // No waitFor/rAF flush needed: the scale must already reflect the event synchronously.
    await settle();
    expect(result.current.zoomScale).toBeGreaterThan(1);

    document.body.removeChild(viewport);
  });

  it("eases a physical-mouse-wheel-classified ctrl+wheel event toward its target instead of jumping instantly", async () => {
    const viewport = document.createElement("div");
    document.body.appendChild(viewport);
    viewport.getBoundingClientRect = () => ({ left: 0, top: 0, right: 1200, bottom: 750, width: 1200, height: 750 }) as DOMRect;
    const { result } = renderHook(() => usePanZoom({ current: viewport }, undefined, noStage));
    const baseScale = result.current.zoomScale;

    act(() => {
      // deltaY quantized to an exact multiple of the cross-browser mouse-wheel tick is
      // unambiguously "wheel" (see classifyWheelEvent in zoom-pan.ts).
      viewport.dispatchEvent(
        new WheelEvent("wheel", { ctrlKey: true, deltaY: -(WHEEL_TICK_DELTA * 3), clientX: 50, clientY: 50, bubbles: true }),
      );
    });

    // Unlike the trackpad path above, the scale must not have jumped yet on this same tick.
    expect(result.current.zoomScale).toBe(baseScale);

    await waitFor(() => expect(result.current.zoomScale).toBeGreaterThan(baseScale));

    document.body.removeChild(viewport);
  });

  it("leaves the scale alone when a physical wheel tick zooms in past the max", () => {
    const viewport = document.createElement("div");
    document.body.appendChild(viewport);
    viewport.getBoundingClientRect = () => ({ left: 0, top: 0, right: 1200, bottom: 750, width: 1200, height: 750 }) as DOMRect;
    const { result } = renderHook(() => usePanZoom({ current: viewport }, undefined, noStage));
    for (let i = 0; i < 200 && result.current.canZoomIn; i++) {
      act(() => result.current.zoomIn());
    }
    const maxScale = result.current.zoomScale;

    act(() => {
      viewport.dispatchEvent(
        new WheelEvent("wheel", { ctrlKey: true, deltaY: -(WHEEL_TICK_DELTA * 3), clientX: 50, clientY: 50, bubbles: true }),
      );
    });

    expect(result.current.zoomScale).toBe(maxScale);
    document.body.removeChild(viewport);
  });

  it("defaults to wheelZoom \"always\": plain wheel zooms and is preventDefault'ed, touchAction is none", async () => {
    const viewport = document.createElement("div");
    document.body.appendChild(viewport);
    viewport.getBoundingClientRect = () => ({ left: 0, top: 0, right: 1200, bottom: 750, width: 1200, height: 750 }) as DOMRect;
    const { result } = renderHook(() => usePanZoom({ current: viewport }, undefined, noStage));
    const event = new WheelEvent("wheel", { deltaY: -2, clientX: 50, clientY: 50, bubbles: true, cancelable: true });

    act(() => {
      viewport.dispatchEvent(event);
    });

    expect(event.defaultPrevented).toBe(true);
    await settle();
    expect(result.current.zoomScale).toBeGreaterThan(1);
    expect(result.current.touchAction).toBe("none");
    document.body.removeChild(viewport);
  });

  it("wheelZoom \"modifier\" leaves a plain wheel to the page: no pan/zoom, no preventDefault, touchAction pan-y", () => {
    const viewport = document.createElement("div");
    document.body.appendChild(viewport);
    const { result } = renderHook(() => usePanZoom({ current: viewport }, "modifier", noStage));
    const event = new WheelEvent("wheel", { deltaY: 40, bubbles: true, cancelable: true });

    act(() => {
      viewport.dispatchEvent(event);
    });

    expect(event.defaultPrevented).toBe(false);
    expect(result.current.panY).toBe(0);
    expect(result.current.zoomScale).toBe(1);
    expect(result.current.touchAction).toBe("pan-y");
    document.body.removeChild(viewport);
  });

  it.each([{ ctrlKey: true }, { metaKey: true }])("wheelZoom \"modifier\" zooms on %o + wheel", async (modifier) => {
    const viewport = document.createElement("div");
    document.body.appendChild(viewport);
    viewport.getBoundingClientRect = () => ({ left: 0, top: 0, right: 1200, bottom: 750, width: 1200, height: 750 }) as DOMRect;
    const { result } = renderHook(() => usePanZoom({ current: viewport }, "modifier", noStage));
    const event = new WheelEvent("wheel", { ...modifier, deltaY: -2, clientX: 50, clientY: 50, bubbles: true, cancelable: true });

    act(() => {
      viewport.dispatchEvent(event);
    });

    expect(event.defaultPrevented).toBe(true);
    await settle();
    expect(result.current.zoomScale).toBeGreaterThan(1);
    document.body.removeChild(viewport);
  });

  it("wheelZoom \"modifier\" pans X on a horizontal-dominant plain wheel and preventDefaults it", async () => {
    const viewport = document.createElement("div");
    document.body.appendChild(viewport);
    const { result } = renderHook(() => usePanZoom({ current: viewport }, "modifier", noStage));
    const event = new WheelEvent("wheel", { deltaX: 30, deltaY: 10, bubbles: true, cancelable: true });

    act(() => {
      viewport.dispatchEvent(event);
    });

    expect(event.defaultPrevented).toBe(true);
    await settle();
    expect(result.current.panX).toBe(-30);
    expect(result.current.panY).toBe(0);
    expect(result.current.zoomScale).toBe(1);
    document.body.removeChild(viewport);
  });

  it.each([
    { mode: "modifier" as const, pointerType: "touch", pans: false, prevented: false },
    { mode: "modifier" as const, pointerType: "mouse", pans: true, prevented: true },
    { mode: "modifier" as const, pointerType: "pen", pans: true, prevented: true },
    { mode: "always" as const, pointerType: "touch", pans: true, prevented: true },
  ])("wheelZoom $mode: a lone $pointerType drag pans=$pans", async ({ mode, pointerType, pans, prevented }) => {
    const viewport = document.createElement("div");
    document.body.appendChild(viewport);
    const stage = document.createElement("div");
    const { result } = renderHook(() => usePanZoom({ current: viewport }, mode, { current: stage }));
    const preventDefault = vi.fn();

    act(() => {
      result.current.handlePointerDown({
        pointerId: 1,
        pointerType,
        button: 0,
        clientX: 100,
        clientY: 100,
        target: viewport,
        preventDefault,
      } as unknown as React.PointerEvent);
    });
    act(() => {
      window.dispatchEvent(new PointerEvent("pointermove", { pointerId: 1, clientX: 110, clientY: 130 }));
    });

    expect(preventDefault).toHaveBeenCalledTimes(prevented ? 1 : 0);
    await nextFrame();
    expect(liveView(stage).panX).toBe(pans ? 10 : 0);
    expect(liveView(stage).panY).toBe(pans ? 30 : 0);

    act(() => {
      window.dispatchEvent(new PointerEvent("pointerup", { pointerId: 1 }));
    });
    document.body.removeChild(viewport);
  });

  const branchingBreadcrumbIn = (viewport: HTMLElement) => {
    const nav = document.createElement("nav");
    nav.className = "gtv-branching-breadcrumb";
    const label = document.createElement("span");
    nav.appendChild(label);
    viewport.appendChild(nav);
    return label;
  };

  it("leaves a plain wheel over the branching breadcrumb to its own scrolling", async () => {
    const viewport = document.createElement("div");
    document.body.appendChild(viewport);
    const target = branchingBreadcrumbIn(viewport);
    const { result } = renderHook(() => usePanZoom({ current: viewport }, undefined, noStage));
    const event = new WheelEvent("wheel", { deltaY: -2, bubbles: true, cancelable: true });

    act(() => {
      target.dispatchEvent(event);
    });

    expect(event.defaultPrevented).toBe(false);
    await settle();
    expect(result.current.zoomScale).toBe(1);
    document.body.removeChild(viewport);
  });

  it.each([
    { modifier: { ctrlKey: true }, insideOtherViewport: false },
    { modifier: { metaKey: true }, insideOtherViewport: true },
  ])("routes $modifier + wheel from a portaled breadcrumb to its owning tree only", async ({ modifier, insideOtherViewport }) => {
    const viewport = document.createElement("div");
    const otherViewport = document.createElement("div");
    document.body.append(viewport, otherViewport);
    viewport.getBoundingClientRect = () => ({ left: 0, top: 0, right: 1200, bottom: 750, width: 1200, height: 750 }) as DOMRect;
    otherViewport.getBoundingClientRect = viewport.getBoundingClientRect;
    const target = branchingBreadcrumbIn(insideOtherViewport ? otherViewport : document.body);
    target.parentElement?.classList.add("gtv-host-breadcrumb", "owner-one");
    const { result: other } = renderHook(() => usePanZoom({ current: otherViewport }, undefined, noStage, { portalBreadcrumbClass: "owner-two" }));
    const { result } = renderHook(() => usePanZoom({ current: viewport }, undefined, noStage, { portalBreadcrumbClass: "owner-one" }));
    const event = new WheelEvent("wheel", { ...modifier, deltaY: -2, clientX: 50, clientY: 50, bubbles: true, cancelable: true });

    act(() => {
      target.dispatchEvent(event);
    });

    expect(event.defaultPrevented).toBe(true);
    await settle();
    expect(result.current.zoomScale).toBeGreaterThan(1);
    expect(other.current.zoomScale).toBe(1);
    target.parentElement?.remove();
    viewport.remove();
    otherViewport.remove();
  });

  it("does not pan on a drag that starts on the branching breadcrumb", async () => {
    const viewport = document.createElement("div");
    document.body.appendChild(viewport);
    const stage = document.createElement("div");
    const target = branchingBreadcrumbIn(viewport);
    const { result } = renderHook(() => usePanZoom({ current: viewport }, undefined, { current: stage }));
    const preventDefault = vi.fn();

    act(() => {
      result.current.handlePointerDown({
        pointerId: 1,
        pointerType: "touch",
        button: 0,
        clientX: 100,
        clientY: 100,
        target,
        preventDefault,
      } as unknown as React.PointerEvent);
    });
    act(() => {
      window.dispatchEvent(new PointerEvent("pointermove", { pointerId: 1, clientX: 110, clientY: 130 }));
    });

    expect(preventDefault).not.toHaveBeenCalled();
    await nextFrame();
    expect(liveView(stage).panX).toBe(0);
    expect(liveView(stage).panY).toBe(0);

    act(() => {
      window.dispatchEvent(new PointerEvent("pointerup", { pointerId: 1 }));
    });
    document.body.removeChild(viewport);
  });

  it("wheelZoom \"modifier\": two lone touch pointers still pinch-zoom", async () => {
    const viewport = document.createElement("div");
    document.body.appendChild(viewport);
    viewport.getBoundingClientRect = () => ({ left: 0, top: 0, right: 1200, bottom: 750, width: 1200, height: 750 }) as DOMRect;
    const stage = document.createElement("div");
    const { result } = renderHook(() => usePanZoom({ current: viewport }, "modifier", { current: stage }));
    const down = (pointerId: number, clientX: number) =>
      result.current.handlePointerDown({
        pointerId,
        pointerType: "touch",
        button: 0,
        clientX,
        clientY: 500,
        target: viewport,
        preventDefault: () => {},
      } as unknown as React.PointerEvent);

    act(() => {
      down(1, 400);
      down(2, 600);
    });
    act(() => {
      window.dispatchEvent(new PointerEvent("pointermove", { pointerId: 1, clientX: 400, clientY: 500 }));
      window.dispatchEvent(new PointerEvent("pointermove", { pointerId: 2, clientX: 600, clientY: 500 }));
    });
    act(() => {
      window.dispatchEvent(new PointerEvent("pointermove", { pointerId: 1, clientX: 300, clientY: 500 }));
      window.dispatchEvent(new PointerEvent("pointermove", { pointerId: 2, clientX: 700, clientY: 500 }));
    });

    await nextFrame();
    expect(liveView(stage).zoomScale).toBeGreaterThan(1);

    const pinched = liveView(stage);
    act(() => {
      window.dispatchEvent(new PointerEvent("pointerup", { pointerId: 1 }));
      window.dispatchEvent(new PointerEvent("pointermove", { pointerId: 2, clientX: 750, clientY: 550 }));
    });
    await nextFrame();
    expect(liveView(stage)).toEqual(pinched);

    act(() => {
      window.dispatchEvent(new PointerEvent("pointerup", { pointerId: 2 }));
    });
    document.body.removeChild(viewport);
  });

  it.each([
    { mode: "modifier" as const, touches: 2, prevented: true },
    { mode: "modifier" as const, touches: 1, prevented: false },
    { mode: "always" as const, touches: 2, prevented: false },
  ])("wheelZoom $mode: a $touches-finger touchmove defaultPrevented=$prevented", ({ mode, touches, prevented }) => {
    const viewport = document.createElement("div");
    document.body.appendChild(viewport);
    renderHook(() => usePanZoom({ current: viewport }, mode, noStage));
    const event = new Event("touchmove", { bubbles: true, cancelable: true });
    Object.defineProperty(event, "touches", { value: { length: touches } });

    act(() => {
      viewport.dispatchEvent(event);
    });

    expect(event.defaultPrevented).toBe(prevented);
    document.body.removeChild(viewport);
  });

  it.each([
    { swipe: "moving", deltaX: 30, atEdge: false },
    { swipe: "clamped at the edge", deltaX: 1_000_000, atEdge: true },
  ])("wheelZoom \"modifier\": a $swipe horizontal wheel pan cancels a running centering", async ({ deltaX, atEdge }) => {
    const viewport = document.createElement("div");
    const content = document.createElement("div");
    const element = document.createElement("div");
    const stage = document.createElement("div");
    document.body.append(viewport, content, element);
    viewport.getBoundingClientRect = () =>
      ({ left: 0, top: 0, right: 1200, bottom: 750, width: 1200, height: 750 }) as DOMRect;
    // The pan clamp reads clientWidth/clientHeight and only applies once content has been framed.
    Object.defineProperty(viewport, "clientWidth", { value: 1200 });
    Object.defineProperty(viewport, "clientHeight", { value: 750 });
    content.getBoundingClientRect = () =>
      ({ left: 0, top: 0, right: 3000, bottom: 4000, width: 3000, height: 4000 }) as DOMRect;
    element.getBoundingClientRect = () =>
      ({ left: 100, top: 200, right: 180, bottom: 240, width: 80, height: 40 }) as DOMRect;
    const { result } = renderHook(() => usePanZoom({ current: viewport }, "modifier", { current: stage }));
    const swipe = () =>
      act(() => {
        viewport.dispatchEvent(new WheelEvent("wheel", { deltaX, bubbles: true, cancelable: true }));
      });

    act(() => result.current.fitToFrame([content]));
    if (atEdge) {
      swipe();
      await settle();
    }
    const edgeX = result.current.panX;
    act(() => result.current.centerOnElement(element, 2));
    // At the edge, swipe before any frame moves the view off it.
    if (!atEdge) await nextFrame();
    swipe();
    await settle();
    const { panX, panY, zoomScale } = result.current;
    // Longer than the centering animation, so a surviving one would have moved the view.
    await act(() => new Promise((resolve) => setTimeout(resolve, 600)));

    if (atEdge) expect(panX).toBe(edgeX);
    expect(zoomScale).toBeLessThan(2);
    expect(result.current).toMatchObject({ panX, panY, zoomScale });
    expect(stage.style.transform).toBe(`translate(${panX}px, ${panY}px) scale(${zoomScale})`);

    viewport.remove();
    content.remove();
    element.remove();
  });

  it.each([
    { input: "trackpad", deltaY: -2, held: false },
    { input: "mouse wheel", deltaY: -100.006103515625, held: false },
    { input: "trackpad (pointer held still)", deltaY: -2, held: true },
  ])("a $input zoom past the scale limit cancels a running centering", async ({ deltaY, held }) => {
    const viewport = document.createElement("div");
    const element = document.createElement("div");
    const stage = document.createElement("div");
    document.body.append(viewport, element);
    viewport.getBoundingClientRect = () =>
      ({ left: 0, top: 0, right: 1200, bottom: 750, width: 1200, height: 750 }) as DOMRect;
    element.getBoundingClientRect = () =>
      ({ left: 100, top: 200, right: 180, bottom: 240, width: 80, height: 40 }) as DOMRect;
    const { result } = renderHook(() => usePanZoom({ current: viewport }, undefined, { current: stage }));

    act(() => result.current.centerOnElement(element, ZOOM_MAX_SCALE));
    await waitFor(() => expect(result.current.zoomScale).toBe(ZOOM_MAX_SCALE));
    const startX = result.current.panX;
    // At the maximum scale, this second centering only pans.
    act(() => result.current.centerOnElement(element, ZOOM_MAX_SCALE));
    await nextFrame();
    if (held) {
      act(() => {
        result.current.handlePointerDown({ pointerId: 1, button: 0, clientX: 0, clientY: 0, target: viewport, preventDefault: () => {} } as unknown as React.PointerEvent);
      });
    }
    act(() => {
      viewport.dispatchEvent(new WheelEvent("wheel", { deltaY, clientX: 50, clientY: 50, bubbles: true, cancelable: true }));
    });
    if (held) {
      act(() => {
        window.dispatchEvent(new PointerEvent("pointerup", { pointerId: 1 }));
      });
    }
    await settle();
    const { panX, panY } = result.current;
    // Longer than the centering animation, so a surviving one would have moved the view.
    await act(() => new Promise((resolve) => setTimeout(resolve, 600)));

    expect(panX).not.toBe(startX);
    expect(result.current).toMatchObject({ panX, panY, zoomScale: ZOOM_MAX_SCALE });
    expect(stage.style.transform).toBe(`translate(${panX}px, ${panY}px) scale(${ZOOM_MAX_SCALE})`);

    viewport.remove();
    element.remove();
  });

  it("clamps modifier-mode horizontal wheel-panning so content can never be dragged fully out of view", () => {
    const viewport = document.createElement("div");
    const content = document.createElement("div");
    document.body.appendChild(viewport);
    document.body.appendChild(content);
    viewport.getBoundingClientRect = () =>
      ({ left: 0, top: 0, right: 1200, bottom: 750, width: 1200, height: 750 }) as DOMRect;
    // clampPanAxis reads clientWidth/clientHeight (not getBoundingClientRect) for the viewport's
    // size — jsdom defaults these to 0, so they must be stubbed too or the clamp math is exercised
    // against the wrong viewport size.
    Object.defineProperty(viewport, "clientWidth", { value: 1200, configurable: true });
    Object.defineProperty(viewport, "clientHeight", { value: 750, configurable: true });
    content.getBoundingClientRect = () =>
      ({ left: 0, top: 0, right: 3000, bottom: 4000, width: 3000, height: 4000 }) as DOMRect;
    const { result } = renderHook(() => usePanZoom({ current: viewport }, "modifier", noStage));

    act(() => {
      result.current.fitToFrame([content]);
    });
    const { zoomScale } = result.current;

    // A wildly large wheel delta, repeated many times, mirrors an unbounded scroll/trackpad drag
    // that would otherwise carry panX/panY off to infinity.
    for (let i = 0; i < 50; i++) {
      act(() => {
        viewport.dispatchEvent(new WheelEvent("wheel", { deltaX: 1_000_000, bubbles: true }));
      });
    }

    const { panX } = result.current;
    const screenRight = panX + 3000 * zoomScale;
    // The content's trailing edge must never be dragged past PAN_MIN_VISIBLE_PX from the
    // viewport's leading edge — some part of the tree always stays visible and draggable back.
    expect(screenRight).toBeGreaterThanOrEqual(PAN_MIN_VISIBLE_PX);

    for (let i = 0; i < 50; i++) {
      act(() => {
        viewport.dispatchEvent(new WheelEvent("wheel", { deltaX: -1_000_000, bubbles: true }));
      });
    }

    const opposite = result.current;
    expect(opposite.panX).toBeLessThanOrEqual(1200 - PAN_MIN_VISIBLE_PX);

    document.body.removeChild(viewport);
    document.body.removeChild(content);
  });

  it("ignores wheel events originating inside the info panel, leaving pan/zoom untouched", () => {
    const viewport = document.createElement("div");
    const panel = document.createElement("div");
    panel.className = "gtv-info-panel";
    const panelChild = document.createElement("p");
    panel.appendChild(panelChild);
    viewport.appendChild(panel);
    document.body.appendChild(viewport);
    viewport.getBoundingClientRect = () =>
      ({ left: 0, top: 0, right: 1200, bottom: 750, width: 1200, height: 750 }) as DOMRect;

    const { result } = renderHook(() => usePanZoom({ current: viewport }, undefined, noStage));

    act(() => {
      panelChild.dispatchEvent(new WheelEvent("wheel", { deltaY: 100, bubbles: true }));
    });

    expect(result.current.panX).toBe(0);
    expect(result.current.panY).toBe(0);
    expect(result.current.zoomScale).toBe(1);

    document.body.removeChild(viewport);
  });

  it("clamps click-and-drag panning so content can never be dragged fully out of view", () => {
    const viewport = document.createElement("div");
    const content = document.createElement("div");
    document.body.appendChild(viewport);
    document.body.appendChild(content);
    viewport.getBoundingClientRect = () =>
      ({ left: 0, top: 0, right: 1200, bottom: 750, width: 1200, height: 750 }) as DOMRect;
    Object.defineProperty(viewport, "clientWidth", { value: 1200, configurable: true });
    Object.defineProperty(viewport, "clientHeight", { value: 750, configurable: true });
    content.getBoundingClientRect = () =>
      ({ left: 0, top: 0, right: 3000, bottom: 4000, width: 3000, height: 4000 }) as DOMRect;
    const { result } = renderHook(() => usePanZoom({ current: viewport }, undefined, noStage));

    act(() => {
      result.current.fitToFrame([content]);
    });
    const { zoomScale } = result.current;

    act(() => {
      result.current.handlePointerDown({
        pointerId: 1,
        button: 0,
        clientX: 0,
        clientY: 0,
        target: viewport,
        preventDefault: () => {},
      } as unknown as React.PointerEvent);
    });

    // A wildly large single drag mirrors a fast/flung pointer move that would otherwise carry
    // panX/panY off to infinity in one step.
    act(() => {
      window.dispatchEvent(new PointerEvent("pointermove", { pointerId: 1, clientX: -1_000_000, clientY: -1_000_000 }));
    });

    const { panX, panY } = result.current;
    const screenRight = panX + 3000 * zoomScale;
    const screenBottom = panY + 4000 * zoomScale;
    expect(screenRight).toBeGreaterThanOrEqual(PAN_MIN_VISIBLE_PX);
    expect(screenBottom).toBeGreaterThanOrEqual(PAN_MIN_VISIBLE_PX);

    act(() => {
      window.dispatchEvent(new PointerEvent("pointermove", { pointerId: 1, clientX: 1_000_000, clientY: 1_000_000 }));
    });

    const opposite = result.current;
    expect(opposite.panX).toBeLessThanOrEqual(1200 - PAN_MIN_VISIBLE_PX);
    expect(opposite.panY).toBeLessThanOrEqual(750 - PAN_MIN_VISIBLE_PX);

    act(() => {
      window.dispatchEvent(new PointerEvent("pointerup", { pointerId: 1 }));
    });

    document.body.removeChild(viewport);
    document.body.removeChild(content);
  });

  it("two-finger touch pinch zooms in around the fingers' midpoint", async () => {
    const viewport = document.createElement("div");
    document.body.appendChild(viewport);
    viewport.getBoundingClientRect = () =>
      ({ left: 0, top: 0, right: 1000, bottom: 1000, width: 1000, height: 1000 }) as DOMRect;
    const stage = document.createElement("div");
    const { result } = renderHook(() => usePanZoom({ current: viewport }, undefined, { current: stage }));

    act(() => {
      result.current.handlePointerDown({
        pointerId: 1,
        button: 0,
        clientX: 400,
        clientY: 500,
        target: viewport,
        preventDefault: () => {},
      } as unknown as React.PointerEvent);
      result.current.handlePointerDown({
        pointerId: 2,
        button: 0,
        clientX: 600,
        clientY: 500,
        target: viewport,
        preventDefault: () => {},
      } as unknown as React.PointerEvent);
    });

    // This first move only captures the starting distance (200px apart) as the pinch baseline —
    // scale stays at 1.
    act(() => {
      window.dispatchEvent(new PointerEvent("pointermove", { pointerId: 1, clientX: 400, clientY: 500 }));
      window.dispatchEvent(new PointerEvent("pointermove", { pointerId: 2, clientX: 600, clientY: 500 }));
    });
    expect(result.current.zoomScale).toBe(1);

    // Fingers spread from 200px to 400px apart — distance doubles. Scale change is amplified by
    // ZOOM_PINCH_SCALE_SPEED, not a plain 1:1 doubling — see that constant's rationale.
    act(() => {
      window.dispatchEvent(new PointerEvent("pointermove", { pointerId: 1, clientX: 300, clientY: 500 }));
      window.dispatchEvent(new PointerEvent("pointermove", { pointerId: 2, clientX: 700, clientY: 500 }));
    });
    await nextFrame();
    expect(liveView(stage).zoomScale).toBeCloseTo(2 ** ZOOM_PINCH_SCALE_SPEED);
    const panXAfterPinch = liveView(stage).panX;

    // Lifting one finger drops back to a plain single-pointer drag, anchored at the remaining one
    // (700, 500) — moving it 50px further should pan by exactly that 50px, with no jump.
    act(() => {
      window.dispatchEvent(new PointerEvent("pointerup", { pointerId: 1 }));
    });
    act(() => {
      window.dispatchEvent(new PointerEvent("pointermove", { pointerId: 2, clientX: 750, clientY: 500 }));
    });
    await nextFrame();
    expect(liveView(stage).panX).toBeCloseTo(panXAfterPinch + 50);
    expect(liveView(stage).zoomScale).toBeCloseTo(2 ** ZOOM_PINCH_SCALE_SPEED);

    act(() => {
      window.dispatchEvent(new PointerEvent("pointerup", { pointerId: 2 }));
    });

    document.body.removeChild(viewport);
  });

  it("ignores a pinch whose fingers start on the same point", () => {
    const viewport = document.createElement("div");
    document.body.appendChild(viewport);
    viewport.getBoundingClientRect = () =>
      ({ left: 0, top: 0, right: 1000, bottom: 1000, width: 1000, height: 1000 }) as DOMRect;
    const { result } = renderHook(() => usePanZoom({ current: viewport }, undefined, noStage));
    const down = (pointerId: number) =>
      result.current.handlePointerDown({
        pointerId,
        button: 0,
        clientX: 500,
        clientY: 500,
        target: viewport,
        preventDefault: () => {},
      } as unknown as React.PointerEvent);

    act(() => {
      down(1);
      down(2);
    });
    act(() => {
      window.dispatchEvent(new PointerEvent("pointermove", { pointerId: 1, clientX: 500, clientY: 500 }));
      window.dispatchEvent(new PointerEvent("pointermove", { pointerId: 2, clientX: 500, clientY: 500 }));
    });
    act(() => {
      window.dispatchEvent(new PointerEvent("pointermove", { pointerId: 2, clientX: 700, clientY: 500 }));
    });
    expect(result.current.zoomScale).toBe(1);

    act(() => {
      window.dispatchEvent(new PointerEvent("pointerup", { pointerId: 1 }));
      window.dispatchEvent(new PointerEvent("pointerup", { pointerId: 2 }));
    });
    document.body.removeChild(viewport);
  });

  it("recomputes the pinch baseline instead of jumping when a third finger joins mid-pinch", async () => {
    const viewport = document.createElement("div");
    document.body.appendChild(viewport);
    viewport.getBoundingClientRect = () =>
      ({ left: 0, top: 0, right: 1000, bottom: 1000, width: 1000, height: 1000 }) as DOMRect;
    const stage = document.createElement("div");
    const { result } = renderHook(() => usePanZoom({ current: viewport }, undefined, { current: stage }));

    act(() => {
      result.current.handlePointerDown({
        pointerId: 1,
        button: 0,
        clientX: 400,
        clientY: 500,
        target: viewport,
        preventDefault: () => {},
      } as unknown as React.PointerEvent);
      result.current.handlePointerDown({
        pointerId: 2,
        button: 0,
        clientX: 600,
        clientY: 500,
        target: viewport,
        preventDefault: () => {},
      } as unknown as React.PointerEvent);
    });
    act(() => {
      window.dispatchEvent(new PointerEvent("pointermove", { pointerId: 1, clientX: 400, clientY: 500 }));
      window.dispatchEvent(new PointerEvent("pointermove", { pointerId: 2, clientX: 600, clientY: 500 }));
    });
    expect(result.current.zoomScale).toBe(1);

    // A third finger lands, then the first finger lifts — the active pair (2, 3) never had its own
    // baseline captured, so it must be recomputed from their current spacing rather than reusing
    // pointers 1/2's stale 200px baseline (which would otherwise cause a sudden zoom jump).
    act(() => {
      result.current.handlePointerDown({
        pointerId: 3,
        button: 0,
        clientX: 650,
        clientY: 500,
        target: viewport,
        preventDefault: () => {},
      } as unknown as React.PointerEvent);
    });
    act(() => {
      window.dispatchEvent(new PointerEvent("pointerup", { pointerId: 1 }));
    });
    act(() => {
      window.dispatchEvent(new PointerEvent("pointermove", { pointerId: 2, clientX: 600, clientY: 500 }));
      window.dispatchEvent(new PointerEvent("pointermove", { pointerId: 3, clientX: 650, clientY: 500 }));
    });
    expect(result.current.zoomScale).toBe(1);

    // Now that pair (2, 3) has its own baseline (50px apart), spreading them to 100px should scale
    // by 2^ZOOM_PINCH_SCALE_SPEED from the pre-third-finger value of 1 — not jump based on the old
    // pair's baseline.
    act(() => {
      window.dispatchEvent(new PointerEvent("pointermove", { pointerId: 2, clientX: 575, clientY: 500 }));
      window.dispatchEvent(new PointerEvent("pointermove", { pointerId: 3, clientX: 675, clientY: 500 }));
    });
    await nextFrame();
    expect(liveView(stage).zoomScale).toBeCloseTo(2 ** ZOOM_PINCH_SCALE_SPEED);

    act(() => {
      window.dispatchEvent(new PointerEvent("pointerup", { pointerId: 2 }));
      window.dispatchEvent(new PointerEvent("pointerup", { pointerId: 3 }));
    });
    document.body.removeChild(viewport);
  });

  it("preserves small node taps, suppresses drag activation, and accepts the next tap", async () => {
    const viewport = document.createElement("div");
    const chip = document.createElement("button");
    chip.className = "gtv-wheel-chip";
    viewport.appendChild(chip);
    document.body.appendChild(viewport);
    const stage = document.createElement("div");
    const onViewportChange = vi.fn();
    const clicked = vi.fn();
    chip.addEventListener("click", clicked);
    chip.addEventListener("dblclick", clicked);
    const { result, unmount } = renderHook(() => usePanZoom({ current: viewport }, undefined, { current: stage }, { onViewportChange }));
    const down = () => act(() => result.current.handlePointerDown({ pointerId: 1, button: 0, clientX: 100, clientY: 100, target: chip } as unknown as React.PointerEvent));
    const move = (x: number) => act(() => { window.dispatchEvent(new PointerEvent("pointermove", { pointerId: 1, clientX: x, clientY: 100 })); });
    const up = () => act(() => { window.dispatchEvent(new PointerEvent("pointerup", { pointerId: 1 })); });
    down();
    move(102);
    up();
    expect(onViewportChange).not.toHaveBeenCalled();
    chip.dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 1 }));
    expect(clicked).toHaveBeenCalledTimes(1);
    down();
    move(106);
    await nextFrame();
    expect(liveView(stage).panX).toBe(6);
    up();
    chip.dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 1 }));
    chip.dispatchEvent(new MouseEvent("dblclick", { bubbles: true, detail: 2 }));
    expect(clicked).toHaveBeenCalledTimes(1);
    chip.dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 0 }));
    expect(clicked).toHaveBeenCalledTimes(2);
    down();
    up();
    chip.dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 1 }));
    expect(clicked).toHaveBeenCalledTimes(3);
    unmount();
    viewport.remove();
  });

  it.each([2, 20])("restores silently during a node gesture moved by %s pixels and accepts the next tap", async (distance) => {
    const viewport = document.createElement("div");
    viewport.getBoundingClientRect = () => ({ left: 0, top: 0, width: 500, height: 400 }) as DOMRect;
    const content = document.createElement("div");
    content.getBoundingClientRect = () => ({ left: 0, top: 0, right: 1000, bottom: 800, width: 1000, height: 800 }) as DOMRect;
    const chip = document.createElement("button");
    chip.className = "gtv-wheel-chip";
    viewport.append(chip);
    document.body.append(viewport);
    const captured = new Set<number>();
    viewport.setPointerCapture = (id) => { captured.add(id); };
    viewport.hasPointerCapture = (id) => captured.has(id);
    viewport.releasePointerCapture = (id) => { captured.delete(id); };
    const stage = document.createElement("div");
    const ref = { current: viewport };
    const stageRef = { current: stage };
    const onViewportChange = vi.fn();
    const clicked = vi.fn();
    chip.addEventListener("click", clicked);
    const { result, rerender, unmount } = renderHook(({ revision }) => usePanZoom(ref, undefined, stageRef, {
      onViewportChange, viewportRestore: { revision, viewport: { x: 20, y: 30, zoom: 2 } },
    }), { initialProps: { revision: 1 } });
    act(() => { result.current.fitToFrame([content], { silent: true }); });
    const down = () => act(() => result.current.handlePointerDown({ pointerId: 1, button: 0, clientX: 100, clientY: 100, target: chip } as unknown as React.PointerEvent));
    down();
    act(() => { window.dispatchEvent(new PointerEvent("pointermove", { pointerId: 1, clientX: 100 + distance, clientY: 100 })); });
    await nextFrame();
    rerender({ revision: 2 });
    const restored = liveView(stage);
    expect(restored).toEqual({ panX: 210, panY: 140, zoomScale: 2 });
    expect(captured.size).toBe(0);
    await waitFor(() => expect(stage.classList.contains("gtv-stage--composited")).toBe(true));
    act(() => {
      window.dispatchEvent(new PointerEvent("pointermove", { pointerId: 1, clientX: 200, clientY: 100 }));
      window.dispatchEvent(new PointerEvent("pointerup", { pointerId: 1 }));
    });
    await nextFrame();
    expect(liveView(stage)).toEqual(restored);
    expect(onViewportChange).not.toHaveBeenCalled();
    down();
    act(() => { window.dispatchEvent(new PointerEvent("pointerup", { pointerId: 1 })); });
    chip.dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 1 }));
    expect(clicked).toHaveBeenCalledOnce();
    unmount();
    viewport.remove();
  });

  it("releases capture and animation and removes activation suppression when unmounted during a node drag", async () => {
    const viewport = document.createElement("div");
    const chip = document.createElement("button");
    chip.className = "gtv-wheel-chip";
    viewport.append(chip);
    document.body.append(viewport);
    const captured = new Set<number>();
    viewport.setPointerCapture = (id) => { captured.add(id); };
    viewport.hasPointerCapture = (id) => captured.has(id);
    viewport.releasePointerCapture = (id) => { captured.delete(id); };
    const stage = document.createElement("div");
    const cancel = vi.fn();
    stage.animate = vi.fn().mockReturnValue({ cancel, effect: { setKeyframes: vi.fn() } });
    const ref = { current: viewport };
    const stageRef = { current: stage };
    const clicked = vi.fn();
    chip.addEventListener("click", clicked);
    const { result, unmount } = renderHook(() => usePanZoom(ref, undefined, stageRef));
    act(() => result.current.handlePointerDown({ pointerId: 1, button: 0, clientX: 100, clientY: 100, target: chip } as unknown as React.PointerEvent));
    act(() => { window.dispatchEvent(new PointerEvent("pointermove", { pointerId: 1, clientX: 120, clientY: 100 })); });
    await nextFrame();
    expect(captured.has(1)).toBe(true);
    expect(stage.animate).toHaveBeenCalledOnce();
    expect(viewport.querySelector<HTMLElement>(".gtv-gesture-shield")?.hidden).toBe(false);
    unmount();
    expect(captured.size).toBe(0);
    expect(cancel).toHaveBeenCalledOnce();
    expect(viewport.querySelector(".gtv-gesture-shield")).toBeNull();
    chip.dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 1 }));
    expect(clicked).toHaveBeenCalledOnce();
    viewport.remove();
  });

  it.each(["pointercancel", "lostpointercapture"])("ends a node drag on %s and ignores later movement", async (type) => {
    const viewport = document.createElement("div");
    const stage = document.createElement("div");
    const node = document.createElement("g");
    node.classList.add("node");
    viewport.append(node);
    document.body.append(viewport);
    viewport.setPointerCapture = vi.fn();
    viewport.hasPointerCapture = () => false;
    const ref = { current: viewport };
    const stageRef = { current: stage };
    const { result, unmount } = renderHook(() => usePanZoom(ref, undefined, stageRef));
    act(() => result.current.handlePointerDown({ pointerId: 1, button: 0, clientX: 100, clientY: 100, target: node } as unknown as React.PointerEvent));
    act(() => { window.dispatchEvent(new PointerEvent("pointermove", { pointerId: 1, clientX: 120, clientY: 100 })); });
    await nextFrame();
    expect(liveView(stage).panX).toBe(20);
    act(() => { viewport.dispatchEvent(new PointerEvent(type, { pointerId: 1, bubbles: true })); });
    await waitFor(() => expect(stage.classList.contains("gtv-stage--composited")).toBe(true));
    expect(viewport.querySelector<HTMLElement>(".gtv-gesture-shield")?.hidden).toBe(true);
    act(() => { window.dispatchEvent(new PointerEvent("pointermove", { pointerId: 1, clientX: 160, clientY: 100 })); });
    await nextFrame();
    expect(liveView(stage).panX).toBe(20);
    unmount();
    viewport.remove();
  });

  it("promotes a stage that mounts after the hook, before its first gesture (#448)", () => {
    const viewport = document.createElement("div");
    const stageRef: { current: HTMLElement | null } = { current: null };
    const { rerender, unmount } = renderHook(() => usePanZoom({ current: viewport }, undefined, stageRef));
    const stage = document.createElement("div");
    stageRef.current = stage;
    rerender();
    expect(stage.classList.contains("gtv-stage--composited")).toBe(true);
    unmount();
  });

  it("binds the shield and wheel handling to a viewport that mounts after the hook (#451)", () => {
    const viewportRef: { current: HTMLElement | null } = { current: null };
    const { rerender, unmount } = renderHook(() => usePanZoom(viewportRef, undefined, noStage));
    const viewport = document.createElement("div");
    document.body.append(viewport);
    viewportRef.current = viewport;
    rerender();
    expect(viewport.querySelector<HTMLElement>(".gtv-gesture-shield")?.hidden).toBe(true);
    const wheel = new WheelEvent("wheel", { deltaY: -WHEEL_TICK_DELTA, ctrlKey: true, bubbles: true, cancelable: true });
    act(() => { viewport.dispatchEvent(wheel); });
    expect(wheel.defaultPrevented).toBe(true);
    unmount();
    expect(viewport.querySelector(".gtv-gesture-shield")).toBeNull();
    viewport.remove();
  });

  it("applies a restore queued before the viewport mounted once it attaches (#451)", () => {
    const viewport = document.createElement("div");
    viewport.getBoundingClientRect = () => ({ left: 0, top: 0, width: 1000, height: 800 }) as DOMRect;
    const content = document.createElement("div");
    content.getBoundingClientRect = () => ({ left: 0, top: 0, right: 2000, bottom: 1600, width: 2000, height: 1600 }) as DOMRect;
    const viewportRef: { current: HTMLElement | null } = { current: null };
    const { result, rerender } = renderHook(() => usePanZoom(viewportRef, undefined, noStage, {
      frameKey: "home", selectedNodeId: "a",
      viewportRestore: { revision: 1, viewport: { x: 20, y: 30, zoom: 2 } },
    }));
    viewportRef.current = viewport;
    rerender();
    act(() => { expect(result.current.fitToFrame([content], { silent: true })).toBe(true); });
    expect(result.current.zoomScale).toBe(2);
  });

  it("rebinds the viewport subscriptions when the viewport element is swapped (#451)", () => {
    const first = document.createElement("div");
    const second = document.createElement("div");
    document.body.append(first, second);
    const viewportRef: { current: HTMLElement | null } = { current: first };
    const { rerender, unmount } = renderHook(() => usePanZoom(viewportRef, undefined, noStage));
    viewportRef.current = second;
    rerender();
    expect(first.querySelector(".gtv-gesture-shield")).toBeNull();
    expect(second.querySelector(".gtv-gesture-shield")).not.toBeNull();
    const stale = new WheelEvent("wheel", { deltaY: -WHEEL_TICK_DELTA, ctrlKey: true, cancelable: true });
    first.dispatchEvent(stale);
    expect(stale.defaultPrevented).toBe(false);
    const live = new WheelEvent("wheel", { deltaY: -WHEEL_TICK_DELTA, ctrlKey: true, bubbles: true, cancelable: true });
    act(() => { second.dispatchEvent(live); });
    expect(live.defaultPrevented).toBe(true);
    unmount();
    first.remove();
    second.remove();
  });

  it.each(["gtv-toolbar", "gtv-wheel-floating-controls", "gtv-zoom-controls"])("preserves controls nested in a node: %s", async (className) => {
    const viewport = document.createElement("div");
    const node = document.createElement("div");
    node.className = "node";
    const control = document.createElement("span");
    control.className = className;
    const svgNode = document.createElementNS("http://www.w3.org/2000/svg", "g");
    svgNode.classList.add("node");
    svgNode.append(control);
    node.append(svgNode);
    viewport.append(node);
    document.body.append(viewport);
    const stage = document.createElement("div");
    const ref = { current: viewport };
    const stageRef = { current: stage };
    const { result, unmount } = renderHook(() => usePanZoom(ref, undefined, stageRef));
    const clicked = vi.fn();
    control.addEventListener("click", clicked);
    act(() => result.current.handlePointerDown({ pointerId: 1, button: 0, clientX: 100, clientY: 100, target: control } as unknown as React.PointerEvent));
    act(() => {
      window.dispatchEvent(new PointerEvent("pointermove", { pointerId: 1, clientX: 130, clientY: 100 }));
      window.dispatchEvent(new PointerEvent("pointerup", { pointerId: 1 }));
    });
    await nextFrame();
    expect(liveView(stage).panX).toBe(0);
    control.dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 1 }));
    expect(clicked).toHaveBeenCalledOnce();
    unmount();
    viewport.remove();
  });

  it("recognizes a node drag after the threshold and transitions into pinch", async () => {
    const viewport = document.createElement("div");
    const node = document.createElement("g");
    node.setAttribute("class", "node");
    viewport.appendChild(node);
    document.body.appendChild(viewport);
    viewport.getBoundingClientRect = () =>
      ({ left: 0, top: 0, right: 1000, bottom: 1000, width: 1000, height: 1000 }) as DOMRect;
    const stage = document.createElement("div");
    const { result } = renderHook(() => usePanZoom({ current: viewport }, undefined, { current: stage }));

    act(() => {
      result.current.handlePointerDown({
        pointerId: 1,
        button: 0,
        clientX: 400,
        clientY: 500,
        target: node,
        preventDefault: () => {},
      } as unknown as React.PointerEvent);
    });

    // A small movement preserves the node tap.
    act(() => {
      window.dispatchEvent(new PointerEvent("pointermove", { pointerId: 1, clientX: 398, clientY: 500 }));
    });
    expect(result.current.panX).toBe(0);
    expect(result.current.panY).toBe(0);

    // A second finger landing on open background still starts a pinch, even though the first
    // finger's pointerdown landed on a node.
    act(() => {
      result.current.handlePointerDown({
        pointerId: 2,
        button: 0,
        clientX: 500,
        clientY: 500,
        target: viewport,
        preventDefault: () => {},
      } as unknown as React.PointerEvent);
    });
    act(() => {
      window.dispatchEvent(new PointerEvent("pointermove", { pointerId: 1, clientX: 300, clientY: 500 }));
      window.dispatchEvent(new PointerEvent("pointermove", { pointerId: 2, clientX: 500, clientY: 500 }));
    });
    expect(result.current.zoomScale).toBe(1);

    act(() => {
      window.dispatchEvent(new PointerEvent("pointermove", { pointerId: 1, clientX: 200, clientY: 500 }));
      window.dispatchEvent(new PointerEvent("pointermove", { pointerId: 2, clientX: 500, clientY: 500 }));
    });
    await nextFrame();
    expect(liveView(stage).zoomScale).toBeCloseTo(1.5 ** ZOOM_PINCH_SCALE_SPEED);

    act(() => {
      window.dispatchEvent(new PointerEvent("pointerup", { pointerId: 1 }));
      window.dispatchEvent(new PointerEvent("pointerup", { pointerId: 2 }));
    });
    document.body.removeChild(viewport);
  });

  it("centerOnElement no-ops when the viewport ref isn't attached to a DOM node", () => {
    const { result } = renderHook(() => usePanZoom(nullRef(), undefined, noStage));

    act(() => {
      result.current.centerOnElement(document.createElement("div"), 1);
    });

    expect(result.current.zoomScale).toBe(1);
    expect(result.current.panX).toBe(0);
    expect(result.current.panY).toBe(0);
  });

  it("centerOnElement no-ops when given no element", () => {
    const viewport = document.createElement("div");
    document.body.appendChild(viewport);
    const { result } = renderHook(() => usePanZoom({ current: viewport }, undefined, noStage));

    act(() => {
      result.current.centerOnElement(null, 1);
      result.current.centerOnElement(undefined, 1);
    });

    expect(result.current.zoomScale).toBe(1);
    document.body.removeChild(viewport);
  });

  it("centerOnElement no-ops when the viewport has zero width/height", () => {
    const viewport = document.createElement("div");
    const element = document.createElement("div");
    document.body.appendChild(viewport);
    document.body.appendChild(element);
    viewport.getBoundingClientRect = () => ({ left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 }) as DOMRect;
    element.getBoundingClientRect = () => ({ left: 10, top: 10, right: 30, bottom: 30, width: 20, height: 20 }) as DOMRect;
    const { result } = renderHook(() => usePanZoom({ current: viewport }, undefined, noStage));

    act(() => {
      result.current.centerOnElement(element, 1);
    });

    expect(result.current.zoomScale).toBe(1);
    expect(result.current.panX).toBe(0);
    expect(result.current.panY).toBe(0);
    document.body.removeChild(viewport);
    document.body.removeChild(element);
  });

  it("centerOnElement animates the element's center to the viewport's center at the given scale, without jumping instantly", async () => {
    const viewport = document.createElement("div");
    const element = document.createElement("div");
    document.body.appendChild(viewport);
    document.body.appendChild(element);
    viewport.getBoundingClientRect = () =>
      ({ left: 0, top: 0, right: 1200, bottom: 750, width: 1200, height: 750 }) as DOMRect;
    element.getBoundingClientRect = () =>
      ({ left: 100, top: 200, right: 180, bottom: 240, width: 80, height: 40 }) as DOMRect;
    const stage = document.createElement("div");
    const { result } = renderHook(() => usePanZoom({ current: viewport }, undefined, { current: stage }));
    const baseScale = result.current.zoomScale;

    act(() => {
      result.current.centerOnElement(element, 2);
    });

    // Must glide smoothly (Google Maps style) rather than jumping to the target on this same tick.
    expect(result.current.zoomScale).toBe(baseScale);

    await nextFrame();
    act(() => {
      result.current.handlePointerDown({ pointerId: 1, button: 0, clientX: 0, clientY: 0, target: viewport, preventDefault: () => {} } as unknown as React.PointerEvent);
      window.dispatchEvent(new PointerEvent("pointerup", { pointerId: 1 }));
    });
    await waitFor(() => expect(result.current.zoomScale).toBe(2));
    await waitFor(() => expect(stage.classList.contains("gtv-stage--composited")).toBe(true));
    expect(viewport.querySelector<HTMLElement>(".gtv-gesture-shield")?.hidden).toBe(true);
    // Element's center (140, 220) at scale 2 must land exactly on the viewport's center (600, 375).
    expect(result.current.panX + 140 * 2).toBeCloseTo(600);
    expect(result.current.panY + 220 * 2).toBeCloseTo(375);

    document.body.removeChild(viewport);
    document.body.removeChild(element);
  });

  it("centerOnElement keeps the current scale when it's already above the target, only panning", async () => {
    const viewport = document.createElement("div");
    const element = document.createElement("div");
    document.body.appendChild(viewport);
    document.body.appendChild(element);
    viewport.getBoundingClientRect = () =>
      ({ left: 0, top: 0, right: 1200, bottom: 750, width: 1200, height: 750 }) as DOMRect;
    element.getBoundingClientRect = () =>
      ({ left: 100, top: 200, right: 180, bottom: 240, width: 80, height: 40 }) as DOMRect;
    const { result } = renderHook(() => usePanZoom({ current: viewport }, undefined, noStage));
    const baseScale = result.current.zoomScale;

    act(() => {
      result.current.centerOnElement(element, baseScale / 2);
    });

    await waitFor(() => expect(result.current.panX + 140 * baseScale).toBeCloseTo(600));
    expect(result.current.zoomScale).toBe(baseScale);
    expect(result.current.panY + 220 * baseScale).toBeCloseTo(375);

    document.body.removeChild(viewport);
    document.body.removeChild(element);
  });

  it("centerOnElement clamps the target scale to at most ZOOM_MAX_SCALE", async () => {
    const viewport = document.createElement("div");
    const element = document.createElement("div");
    document.body.appendChild(viewport);
    document.body.appendChild(element);
    viewport.getBoundingClientRect = () =>
      ({ left: 0, top: 0, right: 1200, bottom: 750, width: 1200, height: 750 }) as DOMRect;
    element.getBoundingClientRect = () =>
      ({ left: 100, top: 200, right: 180, bottom: 240, width: 80, height: 40 }) as DOMRect;
    const { result } = renderHook(() => usePanZoom({ current: viewport }, undefined, noStage));

    act(() => {
      result.current.centerOnElement(element, 999);
    });

    await waitFor(() => expect(result.current.zoomScale).toBe(ZOOM_MAX_SCALE));

    document.body.removeChild(viewport);
    document.body.removeChild(element);
  });

  it("centerOnElement centers within the strip beside a left-obscuring overlay instead of the viewport's full width", async () => {
    const viewport = document.createElement("div");
    const element = document.createElement("div");
    document.body.appendChild(viewport);
    document.body.appendChild(element);
    viewport.getBoundingClientRect = () =>
      ({ left: 0, top: 0, right: 1200, bottom: 750, width: 1200, height: 750 }) as DOMRect;
    element.getBoundingClientRect = () =>
      ({ left: 100, top: 200, right: 180, bottom: 240, width: 80, height: 40 }) as DOMRect;
    const { result } = renderHook(() => usePanZoom({ current: viewport }, undefined, noStage, { obscuredInset: { left: 300 } }));

    act(() => {
      result.current.centerOnElement(element, 2);
    });

    await waitFor(() => expect(result.current.zoomScale).toBe(2));
    // Element's center (140, 220) at scale 2 must land at the midpoint of the visible strip to
    // the right of the 300px-wide overlay: 300 + (1200 - 300) / 2 = 750.
    expect(result.current.panX + 140 * 2).toBeCloseTo(750);
    expect(result.current.panY + 220 * 2).toBeCloseTo(375);

    document.body.removeChild(viewport);
    document.body.removeChild(element);
  });

  it("centerOnElement centers on centeringInset, not the current obscuredInset", async () => {
    const viewport = document.createElement("div");
    const element = document.createElement("div");
    document.body.appendChild(viewport);
    document.body.appendChild(element);
    viewport.getBoundingClientRect = () =>
      ({ left: 0, top: 0, right: 400, bottom: 800, width: 400, height: 800 }) as DOMRect;
    element.getBoundingClientRect = () =>
      ({ left: 100, top: 200, right: 180, bottom: 240, width: 80, height: 40 }) as DOMRect;
    const { result } = renderHook(() =>
      usePanZoom({ current: viewport }, undefined, noStage, { obscuredInset: {}, centeringInset: { bottom: 320 } }),
    );

    act(() => {
      result.current.centerOnElement(element, 2);
    });

    await waitFor(() => expect(result.current.zoomScale).toBe(2));
    expect(result.current.panY + 220 * 2).toBeCloseTo(240);

    document.body.removeChild(viewport);
    document.body.removeChild(element);
  });

  it("centerOnElement calls a centeringInset function at each centering", async () => {
    const viewport = document.createElement("div");
    const element = document.createElement("div");
    document.body.appendChild(viewport);
    document.body.appendChild(element);
    viewport.getBoundingClientRect = () =>
      ({ left: 0, top: 0, right: 400, bottom: 800, width: 400, height: 800 }) as DOMRect;
    element.getBoundingClientRect = () =>
      ({ left: 100, top: 200, right: 180, bottom: 240, width: 80, height: 40 }) as DOMRect;
    let inset: ObscuredInset = {};
    const { result } = renderHook(() =>
      usePanZoom({ current: viewport }, undefined, noStage, { centeringInset: () => inset }),
    );
    inset = { bottom: 320 };

    act(() => {
      result.current.centerOnElement(element, 2);
    });

    await waitFor(() => expect(result.current.zoomScale).toBe(2));
    expect(result.current.panY + 220 * 2).toBeCloseTo(240);

    document.body.removeChild(viewport);
    document.body.removeChild(element);
  });

  describe("centeringRevision", () => {
    async function centered() {
      const viewport = document.createElement("div");
      const content = document.createElement("div");
      const element = document.createElement("div");
      element.id = "node";
      viewport.append(element);
      viewport.getBoundingClientRect = () => ({ left: 0, top: 0, width: 400, height: 800 }) as DOMRect;
      content.getBoundingClientRect = () => ({ left: 0, top: 0, right: 200, bottom: 400, width: 200, height: 400 }) as DOMRect;
      element.getBoundingClientRect = () => ({ left: 100, top: 200, width: 80, height: 40 }) as DOMRect;
      const inset = { current: { bottom: 320 } };
      const centeringInset = () => inset.current;
      const ref = { current: viewport };
      const hook = renderHook(
        ({ revision, frame }) => usePanZoom(ref, undefined, noStage, { centeringInset, centeringRevision: revision, frameKey: frame }),
        { initialProps: { revision: 0, frame: "home" } },
      );
      act(() => hook.result.current.centerOnElement(element, 2));
      await waitFor(() => expect(hook.result.current.zoomScale).toBe(2));
      await settle();
      return { ...hook, viewport, content, inset };
    }

    const glide = () =>
      act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 700));
      });

    it("centers the last centered node again with the current inset", async () => {
      const { result, rerender, inset } = await centered();
      const before = result.current.panY;
      inset.current = { bottom: 0 };
      rerender({ revision: 1, frame: "home" });
      await glide();
      expect(result.current.panY).not.toBeCloseTo(before);
      // The element rect is static, so its content position is read through the previous view.
      expect(result.current.panY).toBeCloseTo(400 - ((220 - before) / 2) * 2);
    });

    type Centered = Awaited<ReturnType<typeof centered>>;

    const press = ({ result, viewport }: Centered) =>
      result.current.handlePointerDown({
        pointerId: 1, button: 0, clientX: 10, clientY: 10, pointerType: "mouse",
        target: viewport, currentTarget: viewport, preventDefault: () => {}, stopPropagation: () => {},
        nativeEvent: new PointerEvent("pointerdown"),
      } as unknown as React.PointerEvent);

    it.each([
      ["a zoom", (hook: Centered) => hook.result.current.zoomOut()],
      ["a drag", (hook: Centered) => {
        press(hook);
        window.dispatchEvent(new PointerEvent("pointermove", { pointerId: 1, clientX: 60, clientY: 60 }));
        window.dispatchEvent(new PointerEvent("pointerup", { pointerId: 1, clientX: 60, clientY: 60 }));
      }],
      ["a fit to a new frame", (hook: Centered) => {
        hook.rerender({ revision: 0, frame: "focus" });
        hook.result.current.fitToFrame([hook.content], { silent: true });
      }],
    ])("leaves the view alone after %s", async (_name, move) => {
      const hook = await centered();
      await act(async () => move(hook));
      await glide();
      const { panX, panY, zoomScale } = hook.result.current;
      hook.inset.current = { bottom: 0 };
      hook.rerender({ revision: 1, frame: "focus" });
      await glide();
      expect(hook.result.current).toMatchObject({ panX, panY, zoomScale });
    });

    it("still centers after a press that did not move the view", async () => {
      const hook = await centered();
      await act(async () => {
        press(hook);
        window.dispatchEvent(new PointerEvent("pointermove", { pointerId: 1, clientX: 10, clientY: 10 }));
        window.dispatchEvent(new PointerEvent("pointerup", { pointerId: 1, clientX: 10, clientY: 10 }));
      });
      const before = hook.result.current.panY;
      hook.inset.current = { bottom: 0 };
      hook.rerender({ revision: 1, frame: "home" });
      await glide();
      expect(hook.result.current.panY).not.toBeCloseTo(before);
    });
  });

  it("centerOnElement reads a centeringInset that changes after mount", async () => {
    const viewport = document.createElement("div");
    const element = document.createElement("div");
    document.body.appendChild(viewport);
    document.body.appendChild(element);
    viewport.getBoundingClientRect = () =>
      ({ left: 0, top: 0, right: 400, bottom: 800, width: 400, height: 800 }) as DOMRect;
    element.getBoundingClientRect = () =>
      ({ left: 100, top: 200, right: 180, bottom: 240, width: 80, height: 40 }) as DOMRect;
    const { result, rerender } = renderHook(
      ({ centeringInset }: { centeringInset?: { left?: number; right?: number; bottom?: number } }) =>
        usePanZoom({ current: viewport }, undefined, noStage, { centeringInset }),
      { initialProps: { centeringInset: undefined as { bottom?: number } | undefined } },
    );
    rerender({ centeringInset: { bottom: 320 } });

    act(() => {
      result.current.centerOnElement(element, 2);
    });

    await waitFor(() => expect(result.current.zoomScale).toBe(2));
    expect(result.current.panY + 220 * 2).toBeCloseTo(240);

    document.body.removeChild(viewport);
    document.body.removeChild(element);
  });

  it("centerOnElement centers above a bottom-obscuring sheet and within the strip beside a right one", async () => {
    const viewport = document.createElement("div");
    const element = document.createElement("div");
    document.body.appendChild(viewport);
    document.body.appendChild(element);
    viewport.getBoundingClientRect = () =>
      ({ left: 0, top: 0, right: 400, bottom: 800, width: 400, height: 800 }) as DOMRect;
    element.getBoundingClientRect = () =>
      ({ left: 100, top: 200, right: 180, bottom: 240, width: 80, height: 40 }) as DOMRect;
    const { result } = renderHook(() => usePanZoom({ current: viewport }, undefined, noStage, { obscuredInset: { bottom: 320 } }));

    act(() => {
      result.current.centerOnElement(element, 2);
    });

    await waitFor(() => expect(result.current.zoomScale).toBe(2));
    // Element's center (140, 220) at scale 2 lands mid-width and at the midpoint of the 480px
    // left visible above the 320px sheet.
    expect(result.current.panX + 140 * 2).toBeCloseTo(200);
    expect(result.current.panY + 220 * 2).toBeCloseTo(240);

    document.body.removeChild(viewport);
    document.body.removeChild(element);
  });

  it("keeps the viewport's pan center fixed on screen when its box is resized", () => {
    let resizeCallback: ((entries: { contentRect: { width: number; height: number } }[]) => void) | null = null;
    const observe = vi.fn();
    const disconnect = vi.fn();
    const originalResizeObserver = global.ResizeObserver;
    global.ResizeObserver = vi.fn().mockImplementation(function (callback) {
      resizeCallback = callback;
      return { observe, disconnect, unobserve: vi.fn() };
    }) as unknown as typeof ResizeObserver;

    const viewport = document.createElement("div");
    document.body.appendChild(viewport);
    const onViewportChange = vi.fn();
    const { result } = renderHook(() => usePanZoom({ current: viewport }, undefined, noStage, { onViewportChange }));

    expect(observe).toHaveBeenCalledWith(viewport);

    act(() => {
      resizeCallback!([{ contentRect: { width: 800, height: 600 } }]);
    });
    // First observation just records the initial size; nothing to compare against yet.
    expect(result.current.panX).toBe(0);
    expect(result.current.panY).toBe(0);

    act(() => {
      resizeCallback!([{ contentRect: { width: 1000, height: 500 } }]);
    });
    // Growing 200px wider / 100px shorter shifts pan by half the delta on each axis, so the point
    // that was centered in the old box stays centered in the new one.
    expect(result.current.panX).toBeCloseTo(100);
    expect(result.current.panY).toBeCloseTo(-50);
    expect(onViewportChange).not.toHaveBeenCalled();

    document.body.removeChild(viewport);
    global.ResizeObserver = originalResizeObserver;
  });

  it("retargets an in-flight wheel glide and ignores ticks that cannot move the target", () => {
    const viewport = document.createElement("div");
    document.body.appendChild(viewport);
    viewport.getBoundingClientRect = () => ({ left: 0, top: 0, right: 1200, bottom: 750, width: 1200, height: 750 }) as DOMRect;
    const { result } = renderHook(() => usePanZoom({ current: viewport }, undefined, noStage));
    const tick = (deltaY: number) =>
      viewport.dispatchEvent(new WheelEvent("wheel", { ctrlKey: true, deltaY, clientX: 50, clientY: 50, bubbles: true }));

    act(() => {
      tick(-(WHEEL_TICK_DELTA * 3));
      tick(-(WHEEL_TICK_DELTA * 3));
      tick(WHEEL_TICK_DELTA * 1000);
      tick(WHEEL_TICK_DELTA * 1000);
    });

    expect(result.current.zoomScale).toBe(1);
    document.body.removeChild(viewport);
  });

  it("ignores resize observations with no entries or no size change", () => {
    let resizeCallback: ((entries: { contentRect: { width: number; height: number } }[]) => void) | null = null;
    const originalResizeObserver = global.ResizeObserver;
    global.ResizeObserver = vi.fn().mockImplementation(function (callback) {
      resizeCallback = callback;
      return { observe: vi.fn(), disconnect: vi.fn(), unobserve: vi.fn() };
    }) as unknown as typeof ResizeObserver;

    const viewport = document.createElement("div");
    document.body.appendChild(viewport);
    const { result } = renderHook(() => usePanZoom({ current: viewport }, undefined, noStage));

    act(() => {
      resizeCallback!([]);
      resizeCallback!([{ contentRect: { width: 800, height: 600 } }]);
      resizeCallback!([{ contentRect: { width: 800, height: 600 } }]);
    });

    expect(result.current.panX).toBe(0);
    expect(result.current.panY).toBe(0);
    document.body.removeChild(viewport);
    global.ResizeObserver = originalResizeObserver;
  });

  it("centerOnElement centers within the strip beside a right-obscuring overlay and cancels an in-flight wheel glide", async () => {
    const viewport = document.createElement("div");
    const element = document.createElement("div");
    document.body.appendChild(viewport);
    document.body.appendChild(element);
    viewport.getBoundingClientRect = () =>
      ({ left: 0, top: 0, right: 1200, bottom: 750, width: 1200, height: 750 }) as DOMRect;
    element.getBoundingClientRect = () =>
      ({ left: 100, top: 200, right: 180, bottom: 240, width: 80, height: 40 }) as DOMRect;
    const { result } = renderHook(() => usePanZoom({ current: viewport }, undefined, noStage, { obscuredInset: { right: 300 } }));

    act(() => {
      viewport.dispatchEvent(
        new WheelEvent("wheel", { ctrlKey: true, deltaY: -(WHEEL_TICK_DELTA * 3), clientX: 50, clientY: 50, bubbles: true }),
      );
      result.current.centerOnElement(element, 2);
    });

    await waitFor(() => expect(result.current.zoomScale).toBe(2));
    expect(result.current.panX + 140 * 2).toBeCloseTo(450);

    document.body.removeChild(viewport);
    document.body.removeChild(element);
  });

  it("ignores window pointer moves from pointers that never went down", () => {
    const viewport = document.createElement("div");
    document.body.appendChild(viewport);
    const { result } = renderHook(() => usePanZoom({ current: viewport }, undefined, noStage));

    act(() => {
      window.dispatchEvent(new PointerEvent("pointermove", { pointerId: 99, clientX: 10, clientY: 10 }));
    });

    expect(result.current.panX).toBe(0);
    document.body.removeChild(viewport);
  });

  it("removes its window pointer listeners on unmount even mid-gesture", () => {
    const viewport = document.createElement("div");
    document.body.appendChild(viewport);
    const { result, unmount } = renderHook(() => usePanZoom({ current: viewport }, undefined, noStage));

    act(() => {
      result.current.handlePointerDown({
        pointerId: 1,
        button: 0,
        clientX: 0,
        clientY: 0,
        target: viewport,
        preventDefault: () => {},
      } as unknown as React.PointerEvent);
    });

    const removeEventListenerSpy = vi.spyOn(window, "removeEventListener");
    unmount();

    expect(removeEventListenerSpy).toHaveBeenCalledWith("pointermove", expect.any(Function));
    expect(removeEventListenerSpy).toHaveBeenCalledWith("pointerup", expect.any(Function));
    expect(removeEventListenerSpy).toHaveBeenCalledWith("pointercancel", expect.any(Function));
    expect(removeEventListenerSpy).toHaveBeenCalledWith("lostpointercapture", expect.any(Function));

    removeEventListenerSpy.mockRestore();
    document.body.removeChild(viewport);
  });

  describe("viewport deep link", () => {
    const mount = (options: Parameters<typeof usePanZoom>[3]) => {
      const viewport = document.createElement("div");
      const content = document.createElement("div");
      document.body.appendChild(viewport);
      document.body.appendChild(content);
      viewport.getBoundingClientRect = () =>
        ({ left: 0, top: 0, right: 1200, bottom: 750, width: 1200, height: 750 }) as DOMRect;
      content.getBoundingClientRect = () =>
        ({ left: 0, top: 0, right: 1200, bottom: 750, width: 1200, height: 750 }) as DOMRect;
      const hook = renderHook(() => usePanZoom({ current: viewport }, undefined, noStage, options));
      const cleanup = () => {
        document.body.removeChild(viewport);
        document.body.removeChild(content);
      };
      return { ...hook, content, cleanup };
    };

    it("applies defaultViewport on the first fitToFrame instead of the fitted view, without notifying", () => {
      const onViewportChange = vi.fn();
      const { result, content, cleanup } = mount({ defaultViewport: { x: 400, y: 300, zoom: 0.5 }, onViewportChange });

      act(() => {
        result.current.fitToFrame([content], { silent: true });
      });

      expect(result.current.zoomScale).toBe(0.5);
      expect(result.current.panX).toBe(1200 / 2 - 400 * 0.5);
      expect(result.current.panY).toBe(750 / 2 - 300 * 0.5);
      expect(onViewportChange).not.toHaveBeenCalled();
      cleanup();
    });

    it("applies defaultViewport only once", () => {
      const { result, content, cleanup } = mount({ defaultViewport: { x: 400, y: 300, zoom: 0.5 } });

      act(() => {
        result.current.fitToFrame([content], { silent: true });
      });
      act(() => {
        result.current.fitToFrame([content]);
      });

      expect(result.current.zoomScale).not.toBe(0.5);
      cleanup();
    });

    it("clamps a seeded zoom to the allowed range", () => {
      const { result, content, cleanup } = mount({ defaultViewport: { x: 0, y: 0, zoom: ZOOM_MAX_SCALE * 10 } });

      act(() => {
        result.current.fitToFrame([content]);
      });

      expect(result.current.zoomScale).toBe(ZOOM_MAX_SCALE);
      cleanup();
    });

    it("ignores centerOnElement right after seeding, then honors it once the guard expires", async () => {
      const { result, content, cleanup } = mount({ defaultViewport: { x: 600, y: 375, zoom: 0.5 } });
      act(() => {
        result.current.fitToFrame([content], { silent: true });
      });

      act(() => {
        result.current.centerOnElement(content, 1.5);
      });
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 700));
      });
      expect(result.current.zoomScale).toBe(0.5);

      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, DEFAULT_VIEWPORT_CENTER_GUARD_MS));
      });
      act(() => {
        result.current.centerOnElement(content, 1.5);
      });
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 700));
      });
      expect(result.current.zoomScale).toBe(1.5);

      cleanup();
    });

    it("notifies the settled content-space viewport after a user zoom, but not after a silent fit", () => {
      const onViewportChange = vi.fn();
      const { result, content, cleanup } = mount({ onViewportChange });

      act(() => {
        result.current.fitToFrame([content], { silent: true });
      });
      expect(onViewportChange).not.toHaveBeenCalled();

      act(() => {
        result.current.zoomIn();
      });
      expect(onViewportChange).toHaveBeenCalledTimes(1);
      const { x, y, zoom } = onViewportChange.mock.calls[0][0];
      expect(zoom).toBe(result.current.zoomScale);
      expect(x).toBeCloseTo((1200 / 2 - result.current.panX) / zoom);
      expect(y).toBeCloseTo((750 / 2 - result.current.panY) / zoom);

      act(() => {
        result.current.fitToFrame([content]);
      });
      expect(onViewportChange).toHaveBeenCalledTimes(2);
      cleanup();
    });
  });
});

describe("usePanZoom background double-tap zoom", () => {
  function setup(wheelZoom: "always" | "modifier" = "always") {
    const viewport = document.createElement("div");
    viewport.getBoundingClientRect = () => ({ left: 0, top: 0, width: 500, height: 400 }) as DOMRect;
    const chip = document.createElement("button");
    chip.className = "gtv-wheel-chip";
    chip.id = "group-a";
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    const node = document.createElementNS("http://www.w3.org/2000/svg", "g");
    node.setAttribute("class", "node");
    node.id = "group-b";
    svg.append(node);
    viewport.append(chip, svg);
    document.body.append(viewport);
    const stage = document.createElement("div");
    let now = 0;
    const clock = vi.spyOn(performance, "now").mockImplementation(() => now);
    const cancelPendingActivation = vi.fn();
    const { result, unmount } = renderHook(() => usePanZoom({ current: viewport }, wheelZoom, { current: stage }, { cancelPendingActivation }));
    const down = (pointerId: number, x: number, y: number, target: Element = viewport, pointerType = "touch") =>
      act(() => { result.current.handlePointerDown({ pointerId, pointerType, button: 0, clientX: x, clientY: y, target, preventDefault: () => {} } as unknown as React.PointerEvent); });
    const move = (pointerId: number, x: number, y: number) =>
      act(() => { window.dispatchEvent(new PointerEvent("pointermove", { pointerId, clientX: x, clientY: y })); });
    const up = (pointerId: number, x: number, y: number, type: "pointerup" | "pointercancel" = "pointerup") =>
      act(() => { window.dispatchEvent(new PointerEvent(type, { pointerId, clientX: x, clientY: y })); });
    const elapse = (ms: number) => { now += ms; };
    const view = async () => {
      await nextFrame();
      return liveView(stage);
    };
    const cleanup = () => {
      unmount();
      viewport.remove();
      clock.mockRestore();
    };
    return { viewport, chip, node, cancelPendingActivation, down, move, up, elapse, view, cleanup };
  }

  it.each(["always", "modifier"] as const)("%s mode: two quick touch taps on background zoom in around the second tap", async (wheelZoom) => {
    const t = setup(wheelZoom);
    t.down(1, 200, 150);
    t.up(1, 200, 150);
    t.elapse(100);
    t.down(2, 204, 152);
    t.up(2, 204, 152);
    // The content point under the second release stays under it: 204 - 204 * 1.5, 152 - 152 * 1.5.
    expect(await t.view()).toEqual({ panX: -102, panY: -76, zoomScale: 1.5 });
    t.cleanup();
  });

  it("does not zoom for a lone tap, a second tap after the window, or a mouse click in between", async () => {
    const t = setup();
    t.down(1, 200, 150);
    t.up(1, 200, 150);
    t.elapse(DOUBLE_CLICK_DELAY_MS + 1);
    t.down(2, 200, 150);
    t.up(2, 200, 150);
    t.elapse(100);
    t.down(3, 200, 150, t.viewport, "mouse");
    t.up(3, 200, 150);
    t.elapse(100);
    t.down(4, 200, 150);
    t.up(4, 200, 150);
    expect(await t.view()).toEqual({ panX: 0, panY: 0, zoomScale: 1 });
    t.cleanup();
  });

  it("jitter within the tap tolerance still pairs, while a drag past it pans and breaks the pair", async () => {
    const t = setup();
    t.down(1, 200, 150);
    t.up(1, 200, 150);
    t.elapse(100);
    t.down(2, 200, 150);
    t.move(2, 203, 151);
    t.up(2, 203, 151);
    expect(await t.view()).toEqual({ panX: -101.5, panY: -75.5, zoomScale: 1.5 });
    t.down(3, 200, 150);
    t.up(3, 200, 150);
    t.elapse(100);
    const before = await t.view();
    t.down(4, 200, 150);
    t.move(4, 220, 150);
    t.up(4, 220, 150);
    t.elapse(100);
    t.down(5, 200, 150);
    t.up(5, 200, 150);
    expect(await t.view()).toEqual({ panX: before.panX + 20, panY: before.panY, zoomScale: before.zoomScale });
    t.cleanup();
  });

  it("repeated tap pairs stop at the maximum zoom scale", async () => {
    const t = setup();
    let id = 1;
    for (let pair = 0; pair < 8; pair++) {
      t.down(id, 200, 150);
      t.up(id, 200, 150);
      t.elapse(100);
      t.down(id + 1, 200, 150);
      t.up(id + 1, 200, 150);
      t.elapse(100);
      id += 2;
    }
    expect((await t.view()).zoomScale).toBe(ZOOM_MAX_SCALE);
    t.cleanup();
  });

  it("a tap held past its maximum duration, or a second tap beyond the distance limit, does not zoom", async () => {
    const t = setup();
    t.down(1, 200, 150);
    t.elapse(DOUBLE_TAP_MAX_TAP_MS + 1);
    t.up(1, 200, 150);
    t.elapse(100);
    t.down(2, 200, 150);
    t.up(2, 200, 150);
    t.elapse(100);
    t.down(3, 200 + DOUBLE_TAP_MAX_DISTANCE_PX + 1, 150);
    t.up(3, 200 + DOUBLE_TAP_MAX_DISTANCE_PX + 1, 150);
    expect(await t.view()).toEqual({ panX: 0, panY: 0, zoomScale: 1 });
    t.cleanup();
  });

  it("a mouse click, another finger or a cancelled touch in between cancels a pending tap", async () => {
    const t = setup();
    t.down(1, 200, 150);
    t.up(1, 200, 150);
    t.elapse(100);
    t.down(2, 200, 150, t.viewport, "mouse");
    t.up(2, 200, 150);
    t.elapse(100);
    t.down(3, 200, 150);
    t.up(3, 200, 150);
    t.elapse(100);
    t.down(4, 200, 150);
    t.down(5, 300, 300);
    t.up(4, 200, 150);
    t.up(5, 300, 300);
    t.elapse(100);
    t.down(6, 200, 150);
    t.up(6, 200, 150, "pointercancel");
    t.elapse(100);
    t.down(7, 200, 150);
    t.up(7, 200, 150);
    expect(await t.view()).toEqual({ panX: 0, panY: 0, zoomScale: 1 });
    t.cleanup();
  });

  it("a background tap then a chip tap zooms around the chip, cancels the pending click once and swallows the chip click", async () => {
    const t = setup();
    t.down(1, 200, 150);
    t.up(1, 200, 150);
    t.elapse(100);
    t.down(2, 204, 152, t.chip);
    expect(t.cancelPendingActivation).toHaveBeenCalledTimes(1);
    t.up(2, 204, 152);
    const chipClick = vi.fn();
    t.chip.addEventListener("click", chipClick);
    const click = new MouseEvent("click", { bubbles: true, cancelable: true, detail: 1 });
    t.chip.dispatchEvent(click);
    expect(chipClick).not.toHaveBeenCalled();
    expect(click.defaultPrevented).toBe(true);
    expect(await t.view()).toEqual({ panX: -102, panY: -76, zoomScale: 1.5 });
    t.cleanup();
  });

  it("a chip tap then a background tap zooms and cancels the pending click once", async () => {
    const t = setup();
    t.down(1, 200, 150, t.chip);
    t.up(1, 200, 150);
    t.elapse(100);
    t.down(2, 200, 150);
    expect(t.cancelPendingActivation).toHaveBeenCalledTimes(1);
    t.up(2, 200, 150);
    expect(await t.view()).toEqual({ panX: -100, panY: -75, zoomScale: 1.5 });
    t.cleanup();
  });

  it("a chip tap then another node's tap zooms and cancels the pending click once", async () => {
    const t = setup();
    t.down(1, 200, 150, t.chip);
    t.up(1, 200, 150);
    t.elapse(100);
    t.down(2, 200, 150, t.node);
    expect(t.cancelPendingActivation).toHaveBeenCalledTimes(1);
    t.up(2, 200, 150);
    expect(await t.view()).toEqual({ panX: -100, panY: -75, zoomScale: 1.5 });
    t.cleanup();
  });

  it("two taps on the same chip do not zoom, cancel nothing and keep the chip click", async () => {
    const t = setup();
    const chipClick = vi.fn();
    t.chip.addEventListener("click", chipClick);
    t.down(1, 200, 150, t.chip);
    t.up(1, 200, 150);
    t.elapse(100);
    t.down(2, 200, 150, t.chip);
    t.up(2, 200, 150);
    expect(t.cancelPendingActivation).not.toHaveBeenCalled();
    t.chip.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, detail: 1 }));
    expect(chipClick).toHaveBeenCalledTimes(1);
    expect(await t.view()).toEqual({ panX: 0, panY: 0, zoomScale: 1 });
    t.cleanup();
  });

});

describe("usePanZoom subscribeView", () => {
  function setup() {
    const viewport = document.createElement("div");
    document.body.appendChild(viewport);
    const stage = document.createElement("div");
    const hook = renderHook(() => usePanZoom({ current: viewport }, "always", { current: stage }));
    return { viewport, stage, ...hook };
  }
  const drag = (result: ReturnType<typeof setup>["result"], viewport: HTMLElement, to: { x: number; y: number }) => {
    act(() => {
      result.current.handlePointerDown({
        pointerId: 1,
        pointerType: "mouse",
        button: 0,
        clientX: 100,
        clientY: 100,
        target: viewport,
        preventDefault: vi.fn(),
      } as unknown as React.PointerEvent);
    });
    act(() => {
      window.dispatchEvent(new PointerEvent("pointermove", { pointerId: 1, clientX: to.x, clientY: to.y }));
    });
  };

  it("calls the listener at once with the current, settled view", () => {
    const { result } = setup();
    const listener = vi.fn();
    act(() => {
      result.current.subscribeView(listener);
    });
    expect(listener).toHaveBeenCalledWith({ x: 0, y: 0, k: 1 }, true);
  });

  it("publishes the live view on each gesture frame, in step with the stage write", async () => {
    const { result, viewport, stage } = setup();
    const listener = vi.fn();
    act(() => {
      result.current.subscribeView(listener);
    });
    listener.mockClear();
    drag(result, viewport, { x: 110, y: 130 });
    await nextFrame();
    expect(listener).toHaveBeenLastCalledWith({ x: 10, y: 30, k: 1 }, false);
    expect(liveView(stage).panX).toBe(10);
  });

  it("publishes the committed view as settled when the gesture ends", async () => {
    const { result, viewport } = setup();
    const listener = vi.fn();
    act(() => {
      result.current.subscribeView(listener);
    });
    drag(result, viewport, { x: 110, y: 130 });
    await nextFrame();
    listener.mockClear();
    act(() => {
      window.dispatchEvent(new PointerEvent("pointerup", { pointerId: 1, clientX: 110, clientY: 130 }));
    });
    expect(listener).toHaveBeenLastCalledWith({ x: 10, y: 30, k: 1 }, true);
  });

  it("publishes a trackpad zoom as unsettled, then settled once the idle timer commits it", async () => {
    const { result, viewport } = setup();
    const listener = vi.fn();
    act(() => {
      result.current.subscribeView(listener);
    });
    listener.mockClear();
    act(() => {
      viewport.dispatchEvent(new WheelEvent("wheel", { ctrlKey: true, deltaY: -2, clientX: 50, clientY: 50, bubbles: true }));
    });
    await nextFrame();
    expect(listener).toHaveBeenLastCalledWith(expect.objectContaining({ k: expect.any(Number) }), false);
    await settle();
    const [view, settled] = listener.mock.lastCall!;
    expect(settled).toBe(true);
    expect(view.k).toBeGreaterThan(1);
  });

  it("stops notifying after unsubscribe", async () => {
    const { result, viewport } = setup();
    const listener = vi.fn();
    let unsubscribe = () => {};
    act(() => {
      unsubscribe = result.current.subscribeView(listener);
    });
    unsubscribe();
    listener.mockClear();
    drag(result, viewport, { x: 110, y: 130 });
    await nextFrame();
    expect(listener).not.toHaveBeenCalled();
  });

  it("keeps a stable subscribeView identity across renders", () => {
    const { result, rerender } = setup();
    const first = result.current.subscribeView;
    rerender();
    expect(result.current.subscribeView).toBe(first);
  });
});

// #475: a will-change layer keeps a high raster scale, so a deep zoom-out floods the tile manager.
describe("usePanZoom stage raster pulse (#475)", () => {
  const COMPOSITED = "gtv-stage--composited";

  function setup() {
    const viewport = document.createElement("div");
    document.body.appendChild(viewport);
    viewport.getBoundingClientRect = () => ({ left: 0, top: 0, right: 1000, bottom: 1000, width: 1000, height: 1000 }) as DOMRect;
    const stage = document.createElement("div");
    const cancel = vi.fn();
    const setKeyframes = vi.fn();
    const animate = vi.fn().mockReturnValue({ cancel, effect: { target: stage, setKeyframes } });
    stage.animate = animate;
    const hook = renderHook(() => usePanZoom({ current: viewport }, undefined, { current: stage }));
    const down = (pointerId: number, clientX: number) =>
      act(() => {
        hook.result.current.handlePointerDown({ pointerId, button: 0, clientX, clientY: 500, target: viewport, preventDefault: () => {} } as unknown as React.PointerEvent);
      });
    down(1, 400);
    down(2, 600);
    const move = (distance: number) =>
      act(() => {
        window.dispatchEvent(new PointerEvent("pointermove", { pointerId: 1, clientX: 500 - distance / 2, clientY: 500 }));
        window.dispatchEvent(new PointerEvent("pointermove", { pointerId: 2, clientX: 500 + distance / 2, clientY: 500 }));
      });
    // Baseline move (200px apart = scale 1); with ZOOM_PINCH_SCALE_SPEED = 1 the scale is distance / 200.
    move(200);
    // One frame per scale, with the stage's class sampled right after the write.
    const frame = async (k: number) => {
      move(200 * k);
      await nextFrame();
      return stage.classList.contains(COMPOSITED);
    };
    const cleanup = () => {
      hook.unmount();
      viewport.remove();
    };
    return { stage, animate, cancel, frame, cleanup, hook, move };
  }

  it("drops the will-change class for the frame of a deep zoom-out, then restores it two frames later", async () => {
    const { stage, animate, cancel, frame, cleanup } = setup();
    expect(await frame(0.468)).toBe(true);
    expect(await frame(0.096)).toBe(false);
    await nextFrame();
    expect(stage.classList.contains(COMPOSITED)).toBe(false);
    await nextFrame();
    expect(stage.classList.contains(COMPOSITED)).toBe(true);
    expect(animate).toHaveBeenCalledOnce();
    expect(cancel).not.toHaveBeenCalled();
    cleanup();
  });

  it("pulses only when the scale halves below the assumed raster scale and 0.25", async () => {
    const { stage, frame, cleanup } = setup();
    const pulsed: number[] = [];
    await frame(0.5);
    for (const k of [0.4, 0.2, 0.15, 0.09, 0.05]) {
      stage.classList.add(COMPOSITED);
      if (!(await frame(k))) pulsed.push(k);
    }
    expect(pulsed).toEqual([0.2, 0.09]);
    cleanup();
  });

  it("does not pulse on the first frame, on zoom-in, or on pan", async () => {
    const { stage, frame, cleanup, hook } = setup();
    expect(await frame(0.1)).toBe(true);
    expect(await frame(0.5)).toBe(true);
    expect(await frame(1.5)).toBe(true);
    expect(await frame(1.2)).toBe(true);
    act(() => {
      window.dispatchEvent(new PointerEvent("pointerup", { pointerId: 2 }));
    });
    act(() => {
      window.dispatchEvent(new PointerEvent("pointermove", { pointerId: 1, clientX: 300, clientY: 500 }));
    });
    await nextFrame();
    expect(stage.classList.contains(COMPOSITED)).toBe(true);
    expect(hook.result.current.zoomScale).toBeGreaterThan(0);
    cleanup();
  });

  it("restores the class at once when the gesture commits", async () => {
    const { stage, frame, cleanup } = setup();
    await frame(0.468);
    expect(await frame(0.096)).toBe(false);
    act(() => {
      window.dispatchEvent(new PointerEvent("pointerup", { pointerId: 1 }));
      window.dispatchEvent(new PointerEvent("pointerup", { pointerId: 2 }));
    });
    expect(stage.classList.contains(COMPOSITED)).toBe(true);
    await nextFrame();
    await nextFrame();
    expect(stage.classList.contains(COMPOSITED)).toBe(true);
    cleanup();
  });

  const release = () =>
    act(() => {
      window.dispatchEvent(new PointerEvent("pointerup", { pointerId: 1 }));
      window.dispatchEvent(new PointerEvent("pointerup", { pointerId: 2 }));
    });

  it("pulses the will-change class when a zoom-in settles above the raster scale (#488)", async () => {
    const { stage, animate, cancel, frame, cleanup } = setup();
    await frame(1.5);
    await frame(2.5);
    release();
    expect(stage.classList.contains(COMPOSITED)).toBe(false);
    await nextFrame();
    expect(stage.classList.contains(COMPOSITED)).toBe(false);
    await nextFrame();
    expect(stage.classList.contains(COMPOSITED)).toBe(true);
    expect(animate).toHaveBeenCalledOnce();
    expect(cancel).not.toHaveBeenCalled();
    cleanup();
  });

  it("does not pulse at settle when the zoom stays at the raster scale", async () => {
    const { stage, frame, cleanup } = setup();
    await frame(1.02);
    release();
    expect(stage.classList.contains(COMPOSITED)).toBe(true);
    await nextFrame();
    expect(stage.classList.contains(COMPOSITED)).toBe(true);
    cleanup();
  });

  it("cancels a pending restore frame on unmount", async () => {
    const { stage, frame, cleanup } = setup();
    await frame(0.468);
    expect(await frame(0.096)).toBe(false);
    cleanup();
    await nextFrame();
    await nextFrame();
    expect(stage.classList.contains(COMPOSITED)).toBe(false);
  });
});
