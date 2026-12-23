import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PAN_ZOOM_SETTLE_MS } from "../constants";
import { usePanZoom } from "../use-pan-zoom";

function setup() {
  const viewport = document.createElement("div");
  const stage = document.createElement("div");
  document.body.appendChild(viewport);
  viewport.appendChild(stage);
  viewport.getBoundingClientRect = () =>
    ({ left: 0, top: 0, right: 1000, bottom: 1000, width: 1000, height: 1000 }) as DOMRect;
  let renders = 0;
  const { result, unmount } = renderHook(() => {
    renders++;
    return usePanZoom({ current: viewport }, "always", { current: stage });
  });
  const transformWrites = vi.fn();
  let transform = "";
  Object.defineProperty(stage.style, "transform", {
    get: () => transform,
    set: (value: string) => {
      transform = value;
      transformWrites(value);
    },
  });
  return {
    viewport,
    stage,
    result,
    transformWrites,
    getRenders: () => renders,
    cleanup: () => {
      unmount();
      viewport.remove();
    },
  };
}

const down = (result: ReturnType<typeof setup>["result"], target: Element) =>
  result.current.handlePointerDown({
    pointerId: 1,
    pointerType: "touch",
    button: 0,
    clientX: 100,
    clientY: 100,
    target,
    preventDefault: () => {},
  } as unknown as React.PointerEvent);

describe("pan/zoom performance invariants", () => {
  let frames: FrameRequestCallback[];

  beforeEach(() => {
    frames = [];
    vi.useFakeTimers();
    vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => frames.push(cb));
    vi.stubGlobal("cancelAnimationFrame", () => {});
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("does not re-render while dragging, and commits once on pointerup", () => {
    const { viewport, result, getRenders, cleanup } = setup();
    act(() => down(result, viewport));
    const rendersBeforeDrag = getRenders();

    for (let i = 1; i <= 50; i++) {
      window.dispatchEvent(new PointerEvent("pointermove", { pointerId: 1, clientX: 100 + i, clientY: 100 }));
    }
    expect(getRenders()).toBe(rendersBeforeDrag);

    act(() => {
      window.dispatchEvent(new PointerEvent("pointerup", { pointerId: 1 }));
    });
    expect(result.current.panX).toBe(50);
    expect(getRenders()).toBeLessThanOrEqual(rendersBeforeDrag + 1);
    cleanup();
  });

  it("does not commit when the pointer pauses mid-drag, only on pointerup", () => {
    const { viewport, stage, result, getRenders, cleanup } = setup();
    act(() => down(result, viewport));
    const rendersBeforeDrag = getRenders();

    window.dispatchEvent(new PointerEvent("pointermove", { pointerId: 1, clientX: 110, clientY: 100 }));
    act(() => {
      frames.splice(0).forEach((cb) => cb(0));
      vi.advanceTimersByTime(PAN_ZOOM_SETTLE_MS * 5);
    });
    expect(getRenders()).toBe(rendersBeforeDrag);
    expect(stage.classList.contains("gtv-stage--composited")).toBe(true);

    act(() => {
      window.dispatchEvent(new PointerEvent("pointerup", { pointerId: 1 }));
    });
    expect(result.current.panX).toBe(10);
    expect(stage.classList.contains("gtv-stage--composited")).toBe(true);
    cleanup();
  });

  it("does not re-render during a trackpad wheel burst, and commits once after it goes idle", () => {
    const { viewport, result, getRenders, cleanup } = setup();
    const rendersBefore = getRenders();

    for (let i = 0; i < 20; i++) {
      viewport.dispatchEvent(new WheelEvent("wheel", { deltaY: -2, clientX: 500, clientY: 500, bubbles: true, cancelable: true }));
    }
    expect(getRenders()).toBe(rendersBefore);

    act(() => {
      vi.advanceTimersByTime(PAN_ZOOM_SETTLE_MS);
    });
    expect(result.current.zoomScale).toBeGreaterThan(1);
    expect(getRenders()).toBeLessThanOrEqual(rendersBefore + 1);
    cleanup();
  });

  it("writes the stage transform once per frame regardless of how many events arrived", () => {
    const { viewport, transformWrites, cleanup } = setup();

    for (let i = 0; i < 20; i++) {
      viewport.dispatchEvent(new WheelEvent("wheel", { deltaY: -2, clientX: 500, clientY: 500, bubbles: true, cancelable: true }));
    }
    expect(transformWrites).not.toHaveBeenCalled();

    frames.splice(0).forEach((cb) => cb(0));
    expect(transformWrites).toHaveBeenCalledTimes(1);
    cleanup();
  });

  const mockAnimate = (stage: HTMLElement) => {
    const setKeyframes = vi.fn();
    const cancel = vi.fn();
    const animate = vi.fn(() => ({ effect: { setKeyframes, target: stage }, cancel }) as unknown as Animation);
    stage.animate = animate;
    return { animate, setKeyframes, cancel };
  };

  it("drives gesture frames and the commit through one held animation, never cancelled", () => {
    const { viewport, stage, result, transformWrites, cleanup } = setup();
    const { animate, setKeyframes, cancel } = mockAnimate(stage);
    act(() => down(result, viewport));

    for (const clientX of [110, 120]) {
      window.dispatchEvent(new PointerEvent("pointermove", { pointerId: 1, clientX, clientY: 100 }));
      frames.splice(0).forEach((cb) => cb(0));
    }
    expect(animate).toHaveBeenCalledTimes(1);
    expect(setKeyframes).toHaveBeenCalledWith([
      { transform: "translate(20px, 0px) scale(1)" },
      { transform: "translate(20px, 0px) scale(1)" },
    ]);
    expect(transformWrites).not.toHaveBeenCalled();

    act(() => {
      window.dispatchEvent(new PointerEvent("pointerup", { pointerId: 1 }));
    });
    // Cancelling would re-layerize the stage and replace its composited layer (#466).
    expect(cancel).not.toHaveBeenCalled();
    expect(stage.style.transform).toBe("translate(20px, 0px) scale(1)");

    act(() => down(result, viewport));
    window.dispatchEvent(new PointerEvent("pointermove", { pointerId: 1, clientX: 110, clientY: 100 }));
    frames.splice(0).forEach((cb) => cb(0));
    expect(animate).toHaveBeenCalledTimes(1);
    cleanup();
    expect(cancel).toHaveBeenCalledTimes(1);
  });

  it("re-creates the held animation when the stage element changes", () => {
    const { viewport, stage, result, cleanup } = setup();
    const first = mockAnimate(stage);
    act(() => down(result, viewport));
    window.dispatchEvent(new PointerEvent("pointermove", { pointerId: 1, clientX: 110, clientY: 100 }));
    frames.splice(0).forEach((cb) => cb(0));

    // The held animation now targets a detached element (the stage was remounted).
    (first.animate.mock.results[0].value as { effect: { target: unknown } }).effect.target = document.createElement("div");
    const second = mockAnimate(stage);
    window.dispatchEvent(new PointerEvent("pointermove", { pointerId: 1, clientX: 120, clientY: 100 }));
    frames.splice(0).forEach((cb) => cb(0));
    expect(first.cancel).toHaveBeenCalledTimes(1);
    expect(second.animate).toHaveBeenCalledTimes(1);
    act(() => { window.dispatchEvent(new PointerEvent("pointerup", { pointerId: 1 })); });
    cleanup();
  });

  it("keeps the stage composited across a pan and leaves it untouched on commit", () => {
    const { viewport, stage, result, cleanup } = setup();
    act(() => down(result, viewport));

    window.dispatchEvent(new PointerEvent("pointermove", { pointerId: 1, clientX: 120, clientY: 100 }));
    frames.splice(0).forEach((cb) => cb(0));
    expect(stage.classList.contains("gtv-stage--composited")).toBe(true);

    act(() => {
      window.dispatchEvent(new PointerEvent("pointerup", { pointerId: 1 }));
    });
    expect(stage.classList.contains("gtv-stage--composited")).toBe(true);
    expect(stage.style.transform).toBe("translate(20px, 0px) scale(1)");
    expect(frames).toHaveLength(0);
    cleanup();
  });

  it("composites the stage from mount, before any gesture", () => {
    const { stage, cleanup } = setup();
    expect(stage.classList.contains("gtv-stage--composited")).toBe(true);
    cleanup();
  });

  const zoomAndSettle = (viewport: HTMLElement) => {
    act(() => {
      viewport.dispatchEvent(new WheelEvent("wheel", { deltaY: -100, clientX: 500, clientY: 500, ctrlKey: true, cancelable: true }));
      frames.splice(0).forEach((cb) => cb(0));
      vi.advanceTimersByTime(PAN_ZOOM_SETTLE_MS);
    });
  };

  it("keeps the stage composited through a zoom commit, without a re-raster frame", () => {
    const { viewport, stage, result, cleanup } = setup();
    zoomAndSettle(viewport);
    expect(result.current.zoomScale).not.toBe(1);
    expect(stage.classList.contains("gtv-stage--composited")).toBe(true);
    expect(frames).toHaveLength(0);
    cleanup();
  });

  it("captures a moving touch on the viewport, shields hover, and restores hit testing on cancel", () => {
    const { viewport, stage, result, cleanup } = setup();
    const captured = new Set<number>();
    viewport.hasPointerCapture = (id) => captured.has(id);
    viewport.setPointerCapture = vi.fn((id) => { captured.add(id); });
    viewport.releasePointerCapture = vi.fn((id) => { captured.delete(id); });
    act(() => down(result, viewport));
    expect(viewport.setPointerCapture).not.toHaveBeenCalled();
    const shield = viewport.querySelector<HTMLElement>(".gtv-gesture-shield")!;
    expect(shield.hidden).toBe(true);
    for (const clientX of [120, 130]) {
      window.dispatchEvent(new PointerEvent("pointermove", { pointerId: 1, pointerType: "touch", clientX, clientY: 100 }));
      frames.splice(0).forEach((cb) => cb(0));
    }
    expect(viewport.setPointerCapture).toHaveBeenCalledExactlyOnceWith(1);
    expect(shield.hidden).toBe(false);
    expect(stage.classList.contains("gtv-stage--composited")).toBe(true);
    act(() => { window.dispatchEvent(new PointerEvent("pointercancel", { pointerId: 1, pointerType: "touch" })); });
    expect(result.current.panX).toBe(30);
    expect(stage.classList.contains("gtv-stage--composited")).toBe(true);
    expect(viewport.querySelector<HTMLElement>(".gtv-gesture-shield")!.hidden).toBe(true);
    cleanup();
    expect(viewport.querySelector(".gtv-gesture-shield")).toBeNull();
  });

  it("releases a captured pointer when unmounted during a gesture", () => {
    const { viewport, result, cleanup } = setup();
    viewport.hasPointerCapture = vi.fn(() => true);
    viewport.setPointerCapture = vi.fn();
    viewport.releasePointerCapture = vi.fn();
    act(() => down(result, viewport));
    window.dispatchEvent(new PointerEvent("pointermove", { pointerId: 1, clientX: 120, clientY: 100 }));
    cleanup();
    expect(viewport.releasePointerCapture).toHaveBeenCalledWith(1);
  });

});
