import type { Box } from "@behindthemusictree/ui";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

import {
  CENTER_ON_ELEMENT_DURATION_MS,
  DEFAULT_VIEWPORT_CENTER_GUARD_MS,
  DOUBLE_CLICK_DELAY_MS,
  DOUBLE_TAP_MAX_DISTANCE_PX,
  DOUBLE_TAP_MAX_TAP_MS,
  DOUBLE_TAP_ZOOM_FACTOR,
  PAN_MIN_VISIBLE_PX,
  PAN_ZOOM_SETTLE_MS,
  TAP_MOVE_TOLERANCE_PX,
  ZOOM_ANIMATION_DURATION_MS,
  ZOOM_FIT_PADDING,
  ZOOM_MAX_SCALE,
  ZOOM_MIN_SCALE,
  ZOOM_PINCH_SCALE_SPEED,
} from "./constants";
import {
  classifyWheelEvent,
  clampZoomScale,
  computeFitFrame,
  computeZoomScale,
  computeZoomScaleForButton,
  createWheelClassifierState,
  viewToViewport,
  viewportToView,
} from "./zoom-pan";
import type { GenreTreeViewport, ObscuredInset, WheelZoomMode } from "./types";

// The stage stays on its own compositor layer for its whole life: promoting it per gesture made
// Chrome create and fully rasterize a fresh layer before the first moving frame (#444).
const STAGE_COMPOSITED_CLASS = "gtv-stage--composited";
// Chromium cc `PictureLayerImpl::MinimumRasterContentsScaleForWillChangeTransform`: a will-change
// layer rasters at the native scale (1) at least, unless the ideal scale is below this ratio, where
// the floor becomes ideal * ratio.
const STAGE_WILL_CHANGE_MIN_SCALE_RATIO = 0.25;
// Chromium cc `ShouldAdjustRasterScale`: a will-change layer is only re-rastered on its own once the
// ideal scale exceeds the raster scale by this ratio; below it a zoomed-in stage stays blurry.
const STAGE_WILL_CHANGE_RERASTER_RATIO = 4;
// Zoom-in ratio over the assumed raster scale that is visibly blurry and worth a pulse at settle.
const STAGE_BLUR_RATIO = 1.05;

// Raster scale cc settles on for a will-change stage at a given zoom (the DPR is already in the
// layout and the layer's device scale is 1, so the ideal scale is k).
function expectedStageRasterScale(k: number) {
  return k >= STAGE_WILL_CHANGE_MIN_SCALE_RATIO ? Math.max(1, k) : k;
}

export interface UsePanZoomOptions {
  defaultViewport?: GenreTreeViewport;
  viewportRestore?: { viewport: GenreTreeViewport; revision: string | number };
  frameKey?: unknown;
  selectedNodeId?: string | null;
  /** See GenreTreeProps.obscuredInset. Read when centering, so a change never re-centers. */
  obscuredInset?: ObscuredInset;
  /** See GenreTreeProps.centeringInset. Read when centering, so a change never re-centers. */
  centeringInset?: ObscuredInset | (() => ObscuredInset);
  /** See GenreTreeProps.centeringRevision. */
  centeringRevision?: string | number;
  /** Called once per fit solve; the returned function gives the label bounds at a candidate scale. */
  createFitLabels?: (view: PanZoomView, viewport: DOMRect) => ((scale: number) => Box | undefined) | undefined;
  onViewportChange?: (viewport: GenreTreeViewport) => void;
  /** Unique class of this tree's branching breadcrumb when its host places it outside the viewport. */
  portalBreadcrumbClass?: string;
  /** Called once when a double-tap pairs, so a node activation still pending from the first tap never fires. */
  cancelPendingActivation?: () => void;
}

export interface PanZoomView {
  x: number;
  y: number;
  k: number;
}

export type PanZoomViewListener = (view: PanZoomView, settled: boolean) => void;

export interface UsePanZoomResult {
  panX: number;
  panY: number;
  zoomScale: number;
  /** Lowest scale manual zoom-out can currently reach (ZOOM_MIN_SCALE, relaxed by a fit). */
  minScale: number;
  /** Subscribes to the live view (`{x, y, k}`: stage translation and scale). The listener is called
   * at once with the current view, then on every gesture frame (same rAF as the stage write, so a
   * viewport-sized layer driven from it stays in step with the stage) and on every commit. For
   * layers that must follow the stage without a React render per frame. `settled` is false on
   * gesture and animation frames: a repaint there re-rasters the stage mid-gesture, so defer any
   * redraw the frame does not strictly need. Returns the unsubscribe. */
  subscribeView: (listener: PanZoomViewListener) => () => void;
  /** Last measured viewport box; null until the first ResizeObserver callback. */
  viewportSize: { width: number; height: number } | null;
  /** CSS transform implementing both pan and zoom as one shared coordinate system — apply this
   * to a single "stage" element and everything inside it (however many DOM subtrees) moves and
   * scales together with no separate synchronization step. */
  transform: string;
  canZoomIn: boolean;
  canZoomOut: boolean;
  zoomIn: () => void;
  zoomOut: () => void;
  /** Recomputes pan/scale so the union bounding box of the given elements (nulls ignored) fits
   * inside the viewport with ZOOM_FIT_PADDING of clearance. No-ops if none are present/measurable.
   * Also relaxes manual zoom-out's floor to match, when this content needs to go further out
   * than ZOOM_MIN_SCALE — see minScale below. The first successful call applies the hook's
   * `defaultViewport` instead of the fitted pan/scale. `silent` keeps the result from reaching
   * `onViewportChange` — for the automatic fit on mount, as opposed to the fit button. */
  fitToFrame: (elements: (Element | null | undefined)[], options?: { silent?: boolean }) => boolean;
  /** Animates pan/scale so `element`'s center glides to the center of the viewport's *available*
   * space at `targetScale` (clamped to [minScale, ZOOM_MAX_SCALE]) — used to bring a clicked node
   * to a comfortable reading scale. `targetScale` is a minimum: if the user is already zoomed in
   * past it, the current scale is kept so selecting a node never zooms out. When the hook's
   * `centeringInset` (or `obscuredInset`) option is set, the element centers within the space that remains
   * visible beside or above the host's panel rather than the full viewport. No-ops if the
   * element/viewport isn't present/measurable. */
  centerOnElement: (element: Element | null | undefined, targetScale: number, automatic?: boolean) => void;
  handlePointerDown: (event: React.PointerEvent) => void;
  /** CSS `touch-action` for the viewport element — see the `wheelZoom` param. */
  touchAction: "none" | "pan-y";
}

/**
 * One pan/zoom stage, anchored to `viewportRef` (the element whose bounding rect defines screen
 * space for cursor-anchored zoom and the zoom buttons' own center). Wheel/pinch zooms at the
 * cursor (Google Maps style); click-and-drag over empty background pans. All of it adjusts `panX`/
 * `panY`/`zoomScale` state directly rather than any ancestor's scroll position, so a consumer
 * applying `transform` to one stage element never needs to keep multiple DOM subtrees in sync.
 *
 * `wheelZoom: "modifier"` is for viewports embedded in a scrolling page (e.g. a stacked list of
 * trees): only Ctrl/Meta+wheel (and trackpad pinch, which arrives as ctrlKey wheel) zooms, a
 * vertical-dominant plain wheel is left alone so the page scrolls (a horizontal-dominant one still
 * pans X), one-finger touch scrolls the page vertically (`touchAction: "pan-y"`) instead of
 * panning the tree, and a two-finger touch pinch zooms the tree.
 *
 * The viewport may attach after the first render (e.g. behind a loading state): its subscriptions
 * bind at the host's next commit, and rebind if the element is swapped.
 *
 * `stageRef` is the element `transform` is applied to. During a gesture the hook writes the
 * transform to it directly, once per frame, and commits `panX`/`panY`/`zoomScale` state (and so
 * re-renders) only when the gesture settles.
 */
export function usePanZoom(
  viewportRef: React.RefObject<HTMLElement | null>,
  wheelZoom: WheelZoomMode = "always",
  stageRef: React.RefObject<HTMLElement | null>,
  options: UsePanZoomOptions = {},
): UsePanZoomResult {
  const [panX, setPanX] = useState(0);
  const [panY, setPanY] = useState(0);
  const [zoomScale, setZoomScale] = useState(1);
  // A ref object keeps its identity when `.current` attaches, so effects keyed on it would miss a
  // viewport that mounts after the hook. Mirror the attached element into state and key the
  // viewport subscriptions on it instead; it also rebinds them when the element is swapped.
  const [viewportElement, setViewportElement] = useState<HTMLElement | null>(null);
  // No dependency list on purpose (like the stage promotion below): it must see a late `.current`.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useLayoutEffect(() => {
    if (viewportRef.current !== viewportElement) setViewportElement(viewportRef.current);
  });

  // Source of truth for pan/zoom while a gesture is in flight; the state above only catches up in
  // commitView, so a burst of wheel/pointer events costs one DOM write per frame, not one React
  // render per event.
  const viewRef = useRef({ x: 0, y: 0, k: 1 });
  const frameIdRef = useRef<number | null>(null);
  const settleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stageAnimationRef = useRef<Animation | null>(null);
  // Raster scale assumed for the stage, and the rAF ids of a pending will-change pulse (see writeStage).
  const rasterScaleRef = useRef<number | null>(null);
  const pulseFramesRef = useRef<number[]>([]);
  const pulseStageRef = useRef<HTMLElement | null>(null);
  const cancelPulse = useCallback(() => {
    pulseFramesRef.current.forEach(cancelAnimationFrame);
    pulseFramesRef.current = [];
  }, []);
  const gestureShieldRef = useRef<HTMLDivElement | null>(null);
  // Runs after every commit, not once: a ref object does not re-render when its element attaches, so
  // a stage mounted after the hook (e.g. behind a loading state) would otherwise never be promoted
  // and its first drag would rasterize. Idempotent.
  useLayoutEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    if (rasterScaleRef.current === null) rasterScaleRef.current = expectedStageRasterScale(viewRef.current.k);
    // A pulse in flight on this very stage owns the class until its restore frame (the commit that
    // settles a zoom re-renders before it); any other missing class is a stage that has none yet.
    const pulsing = pulseFramesRef.current.length > 0 && pulseStageRef.current === stage;
    if (!pulsing && !stage.classList.contains(STAGE_COMPOSITED_CLASS)) {
      cancelPulse();
      stage.classList.add(STAGE_COMPOSITED_CLASS);
    }
  });
  useEffect(() => {
    const viewport = viewportElement;
    if (!viewport) return;
    // A single sibling intercepts hover during wheel input without restyling the tree's descendants.
    const shield = document.createElement("div");
    shield.className = "gtv-gesture-shield";
    shield.hidden = true;
    shield.setAttribute("aria-hidden", "true");
    viewport.appendChild(shield);
    gestureShieldRef.current = shield;
    return () => {
      shield.remove();
      gestureShieldRef.current = null;
    };
  }, [viewportElement]);
  const defaultViewportRef = useRef(options.defaultViewport);
  const operationRef = useRef(0);
  const restoredSelectionRef = useRef<string | null | undefined>(undefined);
  const restoredRevisionRef = useRef<string | number | undefined>(undefined);
  const restoredFrameRef = useRef<unknown>(undefined);
  const pendingRestoreRef = useRef<{ viewport: GenreTreeViewport; revision: string | number; frame: unknown; operation: number } | null>(null);
  const measuredFrameRef = useRef<unknown>(undefined);
  const fittedFrameRef = useRef<{ frame: unknown } | null>(null);
  const frameElementsRef = useRef<(Element | null | undefined)[]>([]);
  const retryFrameRef = useRef<() => void>(() => {});
  const pendingCenterRef = useRef<(() => void) | null>(null);
  const centerGuardUntilRef = useRef(0);
  const lastCenterRef = useRef<{ element: Element; targetScale: number } | null>(null);
  const centeringInsetRef = useRef(options.centeringInset ?? options.obscuredInset);
  useEffect(() => {
    centeringInsetRef.current = options.centeringInset ?? options.obscuredInset;
  }, [options.centeringInset, options.obscuredInset]);
  const onViewportChangeRef = useRef(options.onViewportChange);
  useEffect(() => {
    onViewportChangeRef.current = options.onViewportChange;
  }, [options.onViewportChange]);
  const cancelPendingActivationRef = useRef(options.cancelPendingActivation);
  useEffect(() => {
    cancelPendingActivationRef.current = options.cancelPendingActivation;
  }, [options.cancelPendingActivation]);

  const viewListenersRef = useRef<Set<PanZoomViewListener>>(new Set());
  const notifyView = useCallback((settled: boolean) => {
    const { x, y, k } = viewRef.current;
    viewListenersRef.current.forEach((listener) => listener({ x, y, k }, settled));
  }, []);
  const subscribeView = useCallback(
    (listener: PanZoomViewListener) => {
      viewListenersRef.current.add(listener);
      const { x, y, k } = viewRef.current;
      listener({ x, y, k }, true);
      return () => {
        viewListenersRef.current.delete(listener);
      };
    },
    [],
  );

  // One animation is held for the stage's lifetime: cancelling it re-layerizes the stage, and Chrome
  // then drops its composited layer and builds a new one (#466). The kept will-change layer is not
  // re-rastered when the value stops changing (see pulseStage), so a settled zoom-in pulses it.
  const holdStageTransform = useCallback((stage: HTMLElement, transform: string) => {
    const keyframes = [{ transform }, { transform }];
    const animation = stageAnimationRef.current;
    if (animation && (animation.effect as KeyframeEffect | null)?.target === stage) {
      (animation.effect as KeyframeEffect).setKeyframes(keyframes);
      return;
    }
    animation?.cancel();
    stageAnimationRef.current = stage.animate(keyframes, { duration: Infinity, fill: "forwards" });
  }, []);

  // Drops the will-change hint for two frames so cc re-picks the raster scale in this very commit
  // (it otherwise keeps a will-change layer's scale until the ideal one is ~4x larger). The held
  // animation keeps the layer promoted (#466), so only the hint goes.
  const pulseStage = useCallback((stage: HTMLElement) => {
    cancelPulse();
    pulseStageRef.current = stage;
    stage.classList.remove(STAGE_COMPOSITED_CLASS);
    const restore = () => {
      pulseFramesRef.current = [];
      stage.classList.add(STAGE_COMPOSITED_CLASS);
    };
    const first = requestAnimationFrame(() => {
      pulseFramesRef.current = [requestAnimationFrame(restore)];
    });
    pulseFramesRef.current = [first];
  }, [cancelPulse]);

  const writeStage = useCallback(() => {
    const stage = stageRef.current;
    if (!stage) return;
    notifyView(false);
    const { x, y, k } = viewRef.current;
    const transform = `translate(${x}px, ${y}px) scale(${k})`;
    if (pulseFramesRef.current.length === 0 && !stage.classList.contains(STAGE_COMPOSITED_CLASS)) stage.classList.add(STAGE_COMPOSITED_CLASS);
    if (gestureShieldRef.current?.hidden) gestureShieldRef.current.hidden = false;
    // Mid-gesture frames go through a held Web Animation rather than style.transform: Chrome
    // re-layerizes every paint chunk of the stage (~8ms per frame on the full pop/core tree) on an
    // inline transform change, but applies an animation's value on the compositor directly.
    if (typeof stage.animate !== "function") {
      stage.style.transform = transform;
      return;
    }
    const hadAnimation = stageAnimationRef.current !== null;
    holdStageTransform(stage, transform);
    // Why: cc never lowers the raster scale of a will-change layer (`ShouldAdjustRasterScale`) unless
    // its bounds change, and floors it at the native scale 1 while the ideal scale is >= 0.25
    // (`MinimumRasterContentsScaleForWillChangeTransform`). A deep zoom-out would then raster the
    // whole visible area at scale 1 (hundreds of tiles), exhaust the tile manager and activate with
    // missing tiles on Android (#475). Below 0.25 the floor is ideal / 4, so the restored hint no
    // longer pins a high scale. A zoom-in is left to cc until it re-rasters on its own (4x), and
    // commitView pulses the settled scale.
    const raster = rasterScaleRef.current;
    if (hadAnimation && raster !== null && k < STAGE_WILL_CHANGE_MIN_SCALE_RATIO && k < raster / 2) {
      pulseStage(stage);
      rasterScaleRef.current = k;
    } else if (raster === null || k > raster * STAGE_WILL_CHANGE_RERASTER_RATIO) {
      rasterScaleRef.current = k;
    }
  }, [stageRef, notifyView, holdStageTransform, pulseStage]);

  const commitView = useCallback((notify = true) => {
    if (settleTimerRef.current !== null) {
      clearTimeout(settleTimerRef.current);
      settleTimerRef.current = null;
    }
    if (frameIdRef.current !== null) {
      cancelAnimationFrame(frameIdRef.current);
      frameIdRef.current = null;
    }
    const { x, y, k } = viewRef.current;
    const stage = stageRef.current;
    cancelPulse();
    const raster = rasterScaleRef.current;
    rasterScaleRef.current = expectedStageRasterScale(k);
    if (stage) {
      if (!stage.classList.contains(STAGE_COMPOSITED_CLASS)) stage.classList.add(STAGE_COMPOSITED_CLASS);
      const transform = `translate(${x}px, ${y}px) scale(${k})`;
      // The inline value is the fallback without Web Animations and once the hook unmounts.
      stage.style.transform = transform;
      if (stageAnimationRef.current) {
        holdStageTransform(stage, transform);
        if (raster !== null && rasterScaleRef.current > raster * STAGE_BLUR_RATIO) pulseStage(stage);
      }
    }
    if (gestureShieldRef.current) gestureShieldRef.current.hidden = true;
    notifyView(true);
    setPanX(x);
    setPanY(y);
    setZoomScale(k);
    const viewport = viewportRef.current;
    if (!notify || !onViewportChangeRef.current || !viewport) return;
    const { width, height } = viewport.getBoundingClientRect();
    if (width > 0 && height > 0) onViewportChangeRef.current(viewToViewport({ x, y, k }, width, height));
  }, [stageRef, viewportRef, notifyView, holdStageTransform, cancelPulse, pulseStage]);

  // Tracks every currently-down pointer by id so a second touch landing mid-drag is recognized as
  // the start of a pinch rather than treated as an unrelated pan. Two-finger touch pinch normally
  // never reaches JS at all (the browser treats it as native page zoom) — that's handled by the
  // viewport's touch-action (see `touchAction`; neither "none" nor "pan-y" allows pinch-zoom),
  // which routes both touch points here as ordinary pointer events instead. Under "pan-y" the
  // touchmove listener below additionally stops the browser from claiming a vertically-drifting
  // pinch as a page scroll.
  const activePointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());

  // Set when a gesture changed the view and its commit waits for the pointer's release.
  const gestureMovedRef = useRef(false);

  // Called after every viewRef mutation from an input event: coalesces the DOM write into one
  // rAF and (re)arms the idle timer that commits state once input stops.
  const scheduleFrame = useCallback(() => {
    if (frameIdRef.current === null) {
      frameIdRef.current = requestAnimationFrame(() => {
        frameIdRef.current = null;
        writeStage();
      });
    }
    // Drag/pinch commit on pointerup: an idle commit mid-drag (a pause while aiming) would re-render,
    // and relayout labels.
    if (activePointersRef.current.size > 0) {
      // Release commits it, even if the pointer never moves (a wheel zoom under a held button).
      gestureMovedRef.current = true;
      return;
    }
    if (settleTimerRef.current !== null) clearTimeout(settleTimerRef.current);
    settleTimerRef.current = setTimeout(commitView, PAN_ZOOM_SETTLE_MS);
  }, [writeStage, commitView]);

  // Floor for manual zoom-out (wheel/pinch/button), relaxed below ZOOM_MIN_SCALE whenever
  // fitToFrame computes a more permissive scale for the current content — so manual zoom-out can
  // always reach at least as far out as "fit to frame" does, instead of bottoming out at the
  // static default while fitToFrame jumps straight past it.
  const [minScale, setMinScale] = useState(ZOOM_MIN_SCALE);

  // Content bounding box in local (unscaled, pan-independent) coordinates, captured by the most
  // recent fitToFrame call — lets the pan clamp below convert any future panX/panY/zoomScale into
  // the content's on-screen rect without re-measuring the DOM on every drag/wheel event. Stays
  // null until fitToFrame has run at least once; clampPanAxis treats null as "nothing to clamp
  // against" and passes the pan value through unchanged.
  const contentBoundsRef = useRef<{ originX: number; originY: number; width: number; height: number } | null>(null);

  // Keeps at least PAN_MIN_VISIBLE_PX of content on-screen along each axis, so a drag or wheel-pan
  // can never carry the tree fully out of view with no visible edge left to drag back from. Axes
  // are independent (an X-axis clamp never depends on the current panY, and vice versa), so each
  // can be clamped separately as its own setState updater runs.
  const clampPanAxis = useCallback((pan: number, scale: number, axis: "x" | "y") => {
    const viewport = viewportRef.current;
    const bounds = contentBoundsRef.current;
    if (!viewport || !bounds) return pan;

    const origin = axis === "x" ? bounds.originX : bounds.originY;
    const size = axis === "x" ? bounds.width : bounds.height;
    // clientWidth/clientHeight (not getBoundingClientRect) since this runs on every wheel/pointer-
    // move event and only the viewport's own size is needed, not its position — avoids forcing a
    // synchronous layout read in a hot path.
    const viewportSize = axis === "x" ? viewport.clientWidth : viewport.clientHeight;

    const panMax = viewportSize - PAN_MIN_VISIBLE_PX - origin * scale;
    const panMin = PAN_MIN_VISIBLE_PX - size * scale - origin * scale;
    const lo = Math.min(panMin, panMax);
    const hi = Math.max(panMin, panMax);
    return Math.min(hi, Math.max(lo, pan));
  }, [viewportRef]);

  // A zoom clamped at a scale limit still takes over from a running centering. The scheduled frame
  // commits the position it stopped at.
  const stopCentering = useCallback(() => {
    if (!centerAnimationRef.current) return;
    centerAnimationRef.current = null;
    scheduleFrame();
  }, [scheduleFrame]);

  // Reads/writes viewRef.current (not the zoomScale/minScale state closures) so a burst of
  // events firing faster than React can commit a render — a trackpad delivers many wheel ticks
  // per gesture, a touch pinch many pointermoves per frame — each sees the immediately-preceding
  // event's result instead of a stale pre-render scale. Without this, rapid events either collapse
  // onto one stale base (perceived as sluggish/laggy trackpad zoom) or anchor against the wrong
  // scale (perceived as the zoomed point drifting during a fast pinch).
  const zoomAtPoint = useCallback(
    (computeNewScale: (currentScale: number) => number, clientX: number, clientY: number) => {
      operationRef.current += 1;
      const viewport = viewportRef.current;
      if (!viewport) {
        return;
      }
      const view = viewRef.current;
      const currentScale = view.k;
      const newScale = computeNewScale(currentScale);
      if (newScale === currentScale) {
        stopCentering();
        return;
      }

      // A wheel/pinch zoom mid-glide takes over from centerOnElement's animation immediately,
      // rather than fighting it over the same panX/panY/zoomScale state.
      // eslint-disable-next-line react-hooks/immutability -- see minScaleRef comment in fitToFrame
      centerAnimationRef.current = null;
      lastCenterRef.current = null;

      const rect = viewport.getBoundingClientRect();
      const contentX = (clientX - rect.left - view.x) / currentScale;
      const contentY = (clientY - rect.top - view.y) / currentScale;
      view.x = clientX - rect.left - contentX * newScale;
      view.y = clientY - rect.top - contentY * newScale;
      view.k = newScale;
      scheduleFrame();
    },
    [viewportRef, scheduleFrame, stopCentering],
  );

  // Tracks the ctrl+wheel glide animation started by animateZoomTo below — null when no
  // animation is in flight. `targetScale` (not the already-reached interpolated scale) is what a
  // new wheel event during an in-flight glide extends, so a burst of ticks compounds into one
  // continuous glide-and-settle instead of restarting/jumping on every event, matching Google
  // Maps' feel.
  const zoomAnimationRef = useRef<{
    startScale: number;
    targetScale: number;
    startTime: number;
    clientX: number;
    clientY: number;
  } | null>(null);
  const animationFrameIdRef = useRef<number | null>(null);
  // Running state for classifyWheelEvent (see zoom-pan.ts), distinguishing a physical mouse
  // wheel's few large ticks from a trackpad ctrl+wheel gesture's many small ones so each gets its
  // own response curve.
  const wheelClassifierRef = useRef(createWheelClassifierState());

  // stepZoomAnimation schedules itself for the next frame, so it needs to call its own latest
  // version without referencing the `const` it's assigned to inside its own body (disallowed by
  // the hooks linter, mirroring stablePointerMove/handlePointerMoveRef's ref-indirection below).
  const stepZoomAnimationRef = useRef<() => void>(() => {});

  const stepZoomAnimation = useCallback(() => {
    const anim = zoomAnimationRef.current;
    const viewport = viewportRef.current;
    if (!anim || !viewport) {
      animationFrameIdRef.current = null;
      return;
    }

    const t = Math.min(1, (performance.now() - anim.startTime) / ZOOM_ANIMATION_DURATION_MS);
    const eased = 1 - Math.pow(1 - t, 3);
    const view = viewRef.current;
    const currentScale = view.k;
    const frameScale = anim.startScale + (anim.targetScale - anim.startScale) * eased;

    // Re-anchored every frame (not just once at the start) using the current frame's interpolated
    // scale, so the same content point stays under the cursor throughout the glide rather than
    // only at the end.
    const rect = viewport.getBoundingClientRect();
    const contentX = (anim.clientX - rect.left - view.x) / currentScale;
    const contentY = (anim.clientY - rect.top - view.y) / currentScale;
    view.x = anim.clientX - rect.left - contentX * frameScale;
    view.y = anim.clientY - rect.top - contentY * frameScale;
    view.k = frameScale;
    writeStage();

    if (t < 1) {
      animationFrameIdRef.current = requestAnimationFrame(() => stepZoomAnimationRef.current());
    } else {
      zoomAnimationRef.current = null;
      animationFrameIdRef.current = null;
      commitView();
    }
  }, [viewportRef, writeStage, commitView]);
  useEffect(() => {
    stepZoomAnimationRef.current = stepZoomAnimation;
  }, [stepZoomAnimation]);

  // Entry point for the animated ctrl+wheel zoom path. Retargets an in-flight glide (extending
  // its target and restarting the ease from the current interpolated scale) rather than letting
  // overlapping animations fight, so a fast burst of wheel ticks reads as one continuous glide.
  const animateZoomTo = useCallback(
    (computeNewScale: (currentScale: number) => number, clientX: number, clientY: number) => {
      const inFlight = zoomAnimationRef.current;
      const baseScale = inFlight ? inFlight.targetScale : viewRef.current.k;
      const targetScale = computeNewScale(baseScale);
      if (targetScale === baseScale) {
        stopCentering();
        return;
      }

      // A physical-wheel zoom mid-glide takes over from centerOnElement's animation immediately,
      // rather than fighting it over the same panX/panY/zoomScale state.
      // eslint-disable-next-line react-hooks/immutability -- see minScaleRef comment in fitToFrame
      centerAnimationRef.current = null;
      lastCenterRef.current = null;

      zoomAnimationRef.current = {
        startScale: viewRef.current.k,
        targetScale,
        startTime: performance.now(),
        clientX,
        clientY,
      };

      if (animationFrameIdRef.current === null) {
        animationFrameIdRef.current = requestAnimationFrame(stepZoomAnimation);
      }
    },
    [stepZoomAnimation, stopCentering],
  );

  // Keeps the viewport's current center point fixed on screen when its box is resized (matching
  // Google Maps: resizing the map container never re-fits or re-zooms, it just reveals/hides edges
  // around the same center) — panX/panY shift by half the size delta so the point that was in the
  // middle of the old box is still in the middle of the new one, then get re-clamped in case the
  // resize shrank the viewport below what the current pan allows.
  const viewportSizeRef = useRef<{ width: number; height: number } | null>(null);
  const [viewportSize, setViewportSize] = useState<{ width: number; height: number } | null>(null);
  useEffect(() => {
    const viewport = viewportElement;
    if (!viewport) return;

    const observer = new ResizeObserver((entries) => {
      const entry = entries?.[0];
      if (!entry) { retryFrameRef.current(); return; }
      const { width, height } = entry.contentRect;

      const previous = viewportSizeRef.current;
      viewportSizeRef.current = { width, height };
      if (width > 0 && height > 0) {
        setViewportSize((prev) => (prev?.width === width && prev.height === height ? prev : { width, height }));
      }
      if (!previous || previous.width <= 0 || previous.height <= 0) { retryFrameRef.current(); return; }

      const dx = (width - previous.width) / 2;
      const dy = (height - previous.height) / 2;
      if (dx === 0 && dy === 0) return;

      const view = viewRef.current;
      view.x = clampPanAxis(view.x + dx, view.k, "x");
      view.y = clampPanAxis(view.y + dy, view.k, "y");
      commitView(false);
      retryFrameRef.current();
    });
    observer.observe(viewport);
    return () => observer.disconnect();
  }, [viewportElement, clampPanAxis, commitView]);

  // Non-passive + attached directly to the DOM node (rather than React's onWheel) because
  // React's wheel handler is passive by default, which silently drops preventDefault() — and
  // without it, ctrl+wheel triggers the browser's own page zoom instead of this one. Registered
  // once (zoomAtPoint/clampPanAxis read live scale via refs rather than being deps here) instead
  // of re-subscribing on every scale change, which previously tore down and rebuilt this listener
  // on every single wheel tick during a continuous trackpad gesture.
  useEffect(() => {
    const viewport = viewportElement;
    if (!viewport) {
      return;
    }

    const portalBreadcrumbClass = options.portalBreadcrumbClass;
    const handleWheel = (event: WheelEvent) => {
      const breadcrumb = (event.target as Element).closest?.(".gtv-branching-breadcrumb");
      if (breadcrumb) {
        if (breadcrumb.classList.contains("gtv-host-breadcrumb") &&
          !(portalBreadcrumbClass && breadcrumb.classList.contains(portalBreadcrumbClass))) return;
        // A tall branching breadcrumb scrolls itself; ctrl/meta still zoom the tree rather than the page.
        if (!event.ctrlKey && !event.metaKey) return;
      }
      operationRef.current += 1;
      if (wheelZoom === "modifier" && !event.ctrlKey && !event.metaKey) {
        // A horizontal-dominant swipe has no page scroll to yield to — passing it through would
        // leave the tree un-pannable sideways and let macOS turn it into back/forward navigation.
        if (Math.abs(event.deltaX) <= Math.abs(event.deltaY)) return;
        event.preventDefault();
        centerAnimationRef.current = null;
        const view = viewRef.current;
        const x = clampPanAxis(view.x - event.deltaX, view.k, "x");
        if (x !== view.x) lastCenterRef.current = null;
        view.x = x;
        scheduleFrame();
        return;
      }
      event.preventDefault();
      const now = performance.now();
      const wheelType = classifyWheelEvent(event.deltaY, now, wheelClassifierRef.current);
      if (wheelType === "trackpad") {
        // Trackpad scroll/pinch already arrives as a continuous, high-frequency stream of
        // small deltas — applying it instantly (like Google Maps/MapLibre do) tracks the
        // gesture 1:1 with zero added latency. Easing *each* of these events (as the "wheel"
        // branch below does) stacked a ~200ms lag behind every single one, which read as the
        // trackpad path lagging noticeably behind Google Maps' own feel.
        zoomAtPoint((current) => computeZoomScale(current, event.deltaY, minScaleRef.current), event.clientX, event.clientY);
      } else {
        // A physical wheel's notches are few and chunky (one big jump per click), so easing the
        // glide between them reads as smooth rather than laggy.
        animateZoomTo(
          (current) => computeZoomScaleForButton(current, event.deltaY < 0 ? 1 : -1, minScaleRef.current),
          event.clientX,
          event.clientY,
        );
      }
    };

    const handlePortalWheel = (event: WheelEvent) => {
      if (!portalBreadcrumbClass || (!event.ctrlKey && !event.metaKey) || event.defaultPrevented) return;
      const target = event.target as Element;
      if (viewport.contains(target)) return;
      if (target.closest?.(".gtv-branching-breadcrumb")?.classList.contains(portalBreadcrumbClass)) handleWheel(event);
    };
    // Host placement may use a portal; keep delegation scoped to this tree's own breadcrumb.
    const ownerDocument = viewport.ownerDocument;
    viewport.addEventListener("wheel", handleWheel, { passive: false });
    if (portalBreadcrumbClass) ownerDocument.addEventListener("wheel", handlePortalWheel, { passive: false });
    return () => {
      viewport.removeEventListener("wheel", handleWheel);
      ownerDocument.removeEventListener("wheel", handlePortalWheel);
    };
  }, [animateZoomTo, zoomAtPoint, viewportElement, options.portalBreadcrumbClass, clampPanAxis, scheduleFrame, wheelZoom]);

  // Under "pan-y" the browser may claim a two-finger pinch whose fingers drift vertically as a page
  // scroll (firing pointercancel and killing the pinch). Cancelling touchmove once a second finger
  // is down keeps the gesture ours, while a lone finger still scrolls the page — the same
  // cooperative-gesture split Google Maps uses for embedded maps. Non-passive for the same reason
  // as the wheel listener above.
  useEffect(() => {
    const viewport = viewportElement;
    if (!viewport || wheelZoom !== "modifier") return;
    const handleTouchMove = (event: TouchEvent) => {
      if (event.touches.length >= 2) event.preventDefault();
    };
    viewport.addEventListener("touchmove", handleTouchMove, { passive: false });
    return () => viewport.removeEventListener("touchmove", handleTouchMove);
  }, [viewportElement, wheelZoom]);

  // Fallback for input that never reaches the wheel handler above — e.g. a trackpad/OS/browser
  // combination that doesn't translate a pinch gesture into a ctrlKey wheel event at all.
  // Anchored on the viewport's own center.
  const zoomByButton = useCallback(
    (direction: 1 | -1) => {
      operationRef.current += 1;
      const viewport = viewportRef.current;
      if (!viewport) return;
      const rect = viewport.getBoundingClientRect();
      zoomAtPoint(
        (current) => computeZoomScaleForButton(current, direction, minScaleRef.current),
        rect.left + rect.width / 2,
        rect.top + rect.height / 2,
      );
      commitView();
    },
    [zoomAtPoint, viewportRef, commitView],
  );

  // Generalizes zoomAtPoint's screen->content conversion from a single point to the union
  // bounding box of one or more elements, measured live via getBoundingClientRect() — this way
  // fitting the wheel+tree doesn't require re-deriving their geometry (radius, chip offsets,
  // svg dimensions) a second time here.
  const fitToFrame = useCallback(
    (elements: (Element | null | undefined)[], { silent = false }: { silent?: boolean } = {}) => {
      if (!silent) operationRef.current += 1;
      frameElementsRef.current = elements;
      const viewport = viewportRef.current;
      const present = elements.filter((el): el is Element => Boolean(el));
      if (!viewport || present.length === 0) return false;

      const viewportRect = viewport.getBoundingClientRect();
      if (viewportRect.width <= 0 || viewportRect.height <= 0) return false;

      // computeFitScale subtracts ZOOM_FIT_PADDING*2 from each dimension and deliberately never
      // clamps its lower bound (see zoom-pan.ts) — a viewport too small to hold the padding alone
      // would drive the result negative, mirroring/flinging the tree out of frame. Bail out rather
      // than fit into a viewport that can't even fit the padding.
      if (viewportRect.width <= ZOOM_FIT_PADDING * 2 || viewportRect.height <= ZOOM_FIT_PADDING * 2) return false;

      const rects = present.map((el) => el.getBoundingClientRect());
      const contentLeft = Math.min(...rects.map((r) => r.left));
      const contentTop = Math.min(...rects.map((r) => r.top));
      const contentRight = Math.max(...rects.map((r) => r.right));
      const contentBottom = Math.max(...rects.map((r) => r.bottom));

      const view = viewRef.current;
      const contentWidth = (contentRight - contentLeft) / view.k;
      const contentHeight = (contentBottom - contentTop) / view.k;
      if (contentWidth <= 0 || contentHeight <= 0) return false;

      const contentOriginX = (contentLeft - viewportRect.left - view.x) / view.k;
      const contentOriginY = (contentTop - viewportRect.top - view.y) / view.k;

      contentBoundsRef.current = {
        originX: contentOriginX,
        originY: contentOriginY,
        width: contentWidth,
        height: contentHeight,
      };

      const createFitLabels = options.createFitLabels;
      const { scale: fitScale, bounds: fitBounds } = computeFitFrame(
        {
          x0: contentOriginX,
          y0: contentOriginY,
          x1: contentOriginX + contentWidth,
          y1: contentOriginY + contentHeight,
        },
        viewportRect.width,
        viewportRect.height,
        ZOOM_FIT_PADDING,
        createFitLabels?.(view, viewportRect),
      );

      // Keep viewRef/minScaleRef current immediately so a wheel/pinch event firing right after
      // fitToFrame reads the new scale instead of a stale one from before this render commits.
      const newMinScale = Math.min(ZOOM_MIN_SCALE, fitScale);
      // eslint-disable-next-line react-hooks/immutability -- see comment above
      minScaleRef.current = newMinScale;
      setMinScale(newMinScale);
      measuredFrameRef.current = options.frameKey;
      const pending = pendingRestoreRef.current;
      if (pending && pending.operation !== operationRef.current) {
        pendingRestoreRef.current = null;
        pendingCenterRef.current = null;
        fittedFrameRef.current = { frame: options.frameKey };
        return true;
      }
      if (pending && pending.frame === options.frameKey && pending.operation === operationRef.current) {
        pendingRestoreRef.current = null;
        restoredRevisionRef.current = pending.revision;
        restoredFrameRef.current = pending.frame;
        restoredSelectionRef.current = options.selectedNodeId;
        defaultViewportRef.current = undefined;
        viewRef.current = viewportToView({ ...pending.viewport, zoom: clampZoomScale(pending.viewport.zoom, newMinScale) }, viewportRect.width, viewportRect.height);
        fittedFrameRef.current = { frame: options.frameKey };
        pendingCenterRef.current = null;
        commitView(false);
        return true;
      }
      if (silent && fittedFrameRef.current && fittedFrameRef.current.frame === options.frameKey) {
        const center = pendingCenterRef.current;
        pendingCenterRef.current = null;
        center?.();
        return true;
      }
      fittedFrameRef.current = { frame: options.frameKey };
      lastCenterRef.current = null;
      const center = pendingCenterRef.current;
      pendingCenterRef.current = null;
      if (silent && center && !defaultViewportRef.current) {
        center();
        return true;
      }
      zoomAnimationRef.current = null;
      // eslint-disable-next-line react-hooks/immutability -- cancel the previous viewport operation
      centerAnimationRef.current = null;
      const seed = defaultViewportRef.current;
      if (seed) {
        defaultViewportRef.current = undefined;
        const seeded = viewportToView(
          { ...seed, zoom: clampZoomScale(seed.zoom, newMinScale) },
          viewportRect.width,
          viewportRect.height,
        );
        view.k = seeded.k;
        view.x = seeded.x;
        view.y = seeded.y;
        centerGuardUntilRef.current = performance.now() + DEFAULT_VIEWPORT_CENTER_GUARD_MS;
        commitView(false);
        return true;
      }
      view.k = fitScale;
      view.x = viewportRect.width / 2 - ((fitBounds.x0 + fitBounds.x1) / 2) * fitScale;
      view.y = viewportRect.height / 2 - ((fitBounds.y0 + fitBounds.y1) / 2) * fitScale;
      commitView(!silent);
      return true;
    },
    [viewportRef, commitView, options.frameKey, options.selectedNodeId, options.createFitLabels],
  );

  // Tracks the eased "fly to" glide started by centerOnElement below — unlike zoomAnimationRef's
  // wheel-notch glide (which re-anchors around a fixed *screen* point every frame), this eases
  // panX/panY/zoomScale together toward one fixed target, since the destination here is "this
  // element's content-space center on screen", not "whatever's under the cursor right now" —
  // matching the single smooth flight of Google Maps' own click-to-center-and-zoom.
  const centerAnimationRef = useRef<{
    startPanX: number;
    startPanY: number;
    startScale: number;
    targetPanX: number;
    targetPanY: number;
    targetScale: number;
    startTime: number;
  } | null>(null);
  const centerAnimationFrameIdRef = useRef<number | null>(null);
  // Ref-indirection for the same reason stepZoomAnimationRef needs it above: this schedules its
  // own next frame and can't reference the `const` it's assigned to from inside its own body.
  const stepCenterAnimationRef = useRef<() => void>(() => {});

  const stepCenterAnimation = useCallback(() => {
    const anim = centerAnimationRef.current;
    if (!anim) {
      centerAnimationFrameIdRef.current = null;
      return;
    }

    const t = Math.min(1, (performance.now() - anim.startTime) / CENTER_ON_ELEMENT_DURATION_MS);
    const eased = 1 - Math.pow(1 - t, 3);
    const scale = anim.startScale + (anim.targetScale - anim.startScale) * eased;
    const px = anim.startPanX + (anim.targetPanX - anim.startPanX) * eased;
    const py = anim.startPanY + (anim.targetPanY - anim.startPanY) * eased;

    const view = viewRef.current;
    view.k = scale;
    view.x = px;
    view.y = py;
    writeStage();

    if (t < 1) {
      centerAnimationFrameIdRef.current = requestAnimationFrame(() => stepCenterAnimationRef.current());
    } else {
      // eslint-disable-next-line react-hooks/immutability -- see minScaleRef comment in fitToFrame
      centerAnimationRef.current = null;
      centerAnimationFrameIdRef.current = null;
      commitView();
    }
  }, [writeStage, commitView]);
  useEffect(() => {
    stepCenterAnimationRef.current = stepCenterAnimation;
  }, [stepCenterAnimation]);

  // Same screen->content conversion as fitToFrame/zoomAtPoint, but targeting one element's center
  // at a fixed scale rather than fitting a bounding box — used for "click a node, bring it to a
  // comfortable reading scale, centered" instead of "fit everything on screen". Glides there via
  // stepCenterAnimation rather than jumping instantly.
  const centerOnElement = useCallback(
    (element: Element | null | undefined, targetScale: number, automatic = false) => {
      if (automatic && restoredRevisionRef.current !== undefined && restoredFrameRef.current === options.frameKey && restoredSelectionRef.current === options.selectedNodeId) return;
      if (!automatic) operationRef.current += 1;
      const viewportSize = viewportRef.current?.getBoundingClientRect();
      if (automatic && (measuredFrameRef.current !== options.frameKey || fittedFrameRef.current === null || !viewportSize?.width || !viewportSize.height)) {
        const operation = operationRef.current;
        pendingCenterRef.current = () => {
          if (operation !== operationRef.current) return;
          const currentElement = element?.id
            ? viewportRef.current?.querySelector(`#${CSS.escape(element.id)}`)
            : element;
          centerLatestRef.current(currentElement, targetScale, true);
        };
        return;
      }
      const viewport = viewportRef.current;
      if (!viewport || !element || performance.now() < centerGuardUntilRef.current) return;

      const viewportRect = viewport.getBoundingClientRect();
      if (viewportRect.width <= 0 || viewportRect.height <= 0) return;

      const rect = element.getBoundingClientRect();
      // Reads viewRef/minScaleRef (not the zoomScale/minScale/panX/panY state closures) for the same reason zoomAtPoint does: this is invoked from a D3 click handler
      // rebound only when a largely-unrelated effect's deps change, so a state closure here would
      // compute against whatever pan/zoom was current when that effect last ran rather than the
      // live value.
      const view = viewRef.current;
      const currentScale = view.k;
      const newScale = clampZoomScale(Math.max(targetScale, currentScale), minScaleRef.current);
      const centerX = (rect.left + rect.width / 2 - viewportRect.left - view.x) / currentScale;
      const centerY = (rect.top + rect.height / 2 - viewportRect.top - view.y) / currentScale;
      // With the host's panel covering part of the viewport, "centered on screen" means centered in
      // the strip that remains visible, not the full viewport — otherwise the element ends up right
      // where the panel covers it.
      const inset = centeringInsetRef.current;
      const { left = 0, right = 0, bottom = 0 } = (typeof inset === "function" ? inset() : inset) ?? {};
      const availableCenterX = left + (viewportRect.width - left - right) / 2;
      const availableCenterY = (viewportRect.height - bottom) / 2;
      const targetPanX = availableCenterX - centerX * newScale;
      const targetPanY = availableCenterY - centerY * newScale;

      // Cancel any in-flight wheel-notch glide so it doesn't fight this animation over the same
      // panX/panY/zoomScale state.
      zoomAnimationRef.current = null;
      if (animationFrameIdRef.current !== null) {
        cancelAnimationFrame(animationFrameIdRef.current);
        animationFrameIdRef.current = null;
      }

      lastCenterRef.current = { element, targetScale };
      // eslint-disable-next-line react-hooks/immutability -- see minScaleRef comment in fitToFrame
      centerAnimationRef.current = {
        startPanX: view.x,
        startPanY: view.y,
        startScale: currentScale,
        targetPanX,
        targetPanY,
        targetScale: newScale,
        startTime: performance.now(),
      };
      if (centerAnimationFrameIdRef.current === null) {
        centerAnimationFrameIdRef.current = requestAnimationFrame(() => stepCenterAnimationRef.current());
      }
    },
    [viewportRef, options.frameKey, options.selectedNodeId],
  );

  const centerLatestRef = useRef(centerOnElement);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/immutability -- latest callback for queued reconciliation
    centerLatestRef.current = centerOnElement;
  }, [centerOnElement]);
  useEffect(() => {
    retryFrameRef.current = () => { fitToFrame(frameElementsRef.current, { silent: true }); };
  }, [fitToFrame]);

  const centeringRevisionRef = useRef(options.centeringRevision);
  useEffect(() => {
    if (options.centeringRevision === centeringRevisionRef.current) return;
    centeringRevisionRef.current = options.centeringRevision;
    const last = lastCenterRef.current;
    // A queued centering is newer than the recorded one.
    if (!last || pendingCenterRef.current) return;
    const element = last.element.id
      ? viewportRef.current?.querySelector(`#${CSS.escape(last.element.id)}`)
      : last.element;
    centerLatestRef.current(element, last.targetScale);
  }, [options.centeringRevision, viewportRef]);

  // Content gestures stay candidates until movement distinguishes a drag from a tap.
  const lastPointRef = useRef({ x: 0, y: 0 });
  const candidatePointersRef = useRef(new Set<number>());
  const suppressActivationRef = useRef(false);
  useEffect(() => {
    const viewport = viewportElement;
    if (!viewport) return;
    const suppress = (event: MouseEvent) => {
      if (!suppressActivationRef.current || event.detail === 0) return;
      event.preventDefault();
      event.stopImmediatePropagation();
    };
    viewport.addEventListener("click", suppress, true);
    viewport.addEventListener("dblclick", suppress, true);
    return () => {
      viewport.removeEventListener("click", suppress, true);
      viewport.removeEventListener("dblclick", suppress, true);
    };
  }, [viewportElement]);

  // handlePointerDown/handlePointerMove/handlePointerUp are registered as window listeners via
  // referentially-stable wrappers (see stablePointerMove/stablePointerUp below), so they can't just
  // read minScale directly — that would freeze it at whatever value was current when the listener
  // was attached. Mirroring it into a ref gives the closures a live read instead; every
  // setMinScale call site updates its ref in the same spot, so there's no separate effect racing
  // those writes.
  const minScaleRef = useRef(minScale);

  // Pointers whose pointerdown landed on a toolbar/control, or (in "modifier" mode) any touch
  // pointer: excluded from single-pointer pan (so they don't fight that element's own click/hover
  // handling, or the page's own vertical scroll) but still tracked so a pinch that starts on top of
  // content — the common case, since the tree fills most of the screen — still works.
  const suppressedPointersRef = useRef<Set<number>>(new Set());
  // Also remembers which pointer ids the current baseline was computed from, so a third finger
  // landing (or the active pair otherwise changing) recomputes it instead of reusing a stale
  // distance/scale from a different pair — which would otherwise cause a sudden jump in zoom.
  const pinchStartRef = useRef<{ ids: [number, number]; distance: number; scale: number } | null>(null);
  // A lone touch that starts on background (not a node, chip or control) is a tap candidate. Its
  // tap is "paired" when it follows a completed tap closely enough; a paired tap zooms in around its
  // release. An unpaired completed tap waits for a second one; any other input clears it.
  // `nodeKey` identifies the node under a tap (null on background), so two taps on one node don't pair.
  const tapCandidateRef = useRef<{ pointerId: number; x: number; y: number; time: number; paired: boolean; nodeKey: unknown } | null>(null);
  const completedTapRef = useRef<{ x: number; y: number; time: number; nodeKey: unknown } | null>(null);

  const capturePointers = useCallback(() => {
    const viewport = viewportRef.current;
    if (!viewport?.setPointerCapture) return;
    // Transfer implicit touch capture to the viewport only after a drag or pinch is recognized.
    for (const id of activePointersRef.current.keys()) {
      if (!viewport.hasPointerCapture(id)) viewport.setPointerCapture(id);
    }
  }, [viewportRef]);
  const releasePointers = useCallback(() => {
    const viewport = viewportRef.current;
    for (const id of activePointersRef.current.keys()) {
      if (viewport?.hasPointerCapture?.(id)) viewport.releasePointerCapture(id);
    }
  }, [viewportRef]);

  const pinchPointerIds = useCallback((pointers: Map<number, { x: number; y: number }>): [number, number] => {
    const ids = Array.from(pointers.keys());
    return [ids[0], ids[1]];
  }, []);

  const handlePointerMove = useCallback(
    (event: PointerEvent) => {
      const pointers = activePointersRef.current;
      if (!pointers.has(event.pointerId)) return;
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });

      // A tap candidate stays still until it moves past the tap tolerance; only then does it pan.
      const tap = tapCandidateRef.current;
      if (tap?.pointerId === event.pointerId) {
        if (Math.hypot(event.clientX - tap.x, event.clientY - tap.y) < TAP_MOVE_TOLERANCE_PX) return;
        tapCandidateRef.current = null;
      }

      if (pointers.size >= 2) {
        const [idA, idB] = pinchPointerIds(pointers);
        const a = pointers.get(idA)!;
        const b = pointers.get(idB)!;
        const distance = Math.hypot(a.x - b.x, a.y - b.y);
        const current = pinchStartRef.current;
        if (!current || current.ids[0] !== idA || current.ids[1] !== idB) {
          pinchStartRef.current = { ids: [idA, idB], distance, scale: viewRef.current.k };
          return;
        }
        if (current.distance <= 0) {
          return;
        }
        candidatePointersRef.current.clear();
        gestureMovedRef.current = true;
        suppressActivationRef.current = true;
        capturePointers();
        zoomAtPoint(
          () =>
            clampZoomScale(
              current.scale * Math.pow(distance / current.distance, ZOOM_PINCH_SCALE_SPEED),
              minScaleRef.current,
            ),
          (a.x + b.x) / 2,
          (a.y + b.y) / 2,
        );
        return;
      }

      if (suppressedPointersRef.current.has(event.pointerId)) return;

      if (candidatePointersRef.current.has(event.pointerId)) {
        if (Math.hypot(event.clientX - lastPointRef.current.x, event.clientY - lastPointRef.current.y) < TAP_MOVE_TOLERANCE_PX) return;
        candidatePointersRef.current.delete(event.pointerId);
      }
      gestureMovedRef.current = true;
      suppressActivationRef.current = true;
      // eslint-disable-next-line react-hooks/immutability -- interrupt the live centering animation on recognized drag
      centerAnimationRef.current = null;
      capturePointers();
      const dx = event.clientX - lastPointRef.current.x;
      const dy = event.clientY - lastPointRef.current.y;
      lastPointRef.current = { x: event.clientX, y: event.clientY };
      const view = viewRef.current;
      const x = clampPanAxis(view.x + dx, view.k, "x");
      const y = clampPanAxis(view.y + dy, view.k, "y");
      if (x !== view.x || y !== view.y) lastCenterRef.current = null;
      view.x = x;
      view.y = y;
      scheduleFrame();
    },
    [zoomAtPoint, clampPanAxis, pinchPointerIds, scheduleFrame, capturePointers],
  );

  // handlePointerMove/handlePointerUp are recreated whenever zoomAtPoint (and so zoomScale)
  // changes, e.g. mid-pinch — but window.addEventListener/removeEventListener only match by
  // function identity. Registering these referentially stable wrappers instead (which delegate to
  // the latest handler via ref) means the exact same function passed to addEventListener is always
  // the one passed to removeEventListener, so a pinch never leaves a stale listener attached.
  const handlePointerMoveRef = useRef(handlePointerMove);
  useEffect(() => {
    handlePointerMoveRef.current = handlePointerMove;
  }, [handlePointerMove]);
  const handlePointerUpRef = useRef<(event: PointerEvent) => void>(() => {});
  const stablePointerMove = useCallback((event: PointerEvent) => handlePointerMoveRef.current(event), []);
  const stablePointerUp = useCallback((event: PointerEvent) => handlePointerUpRef.current(event), []);
  const stableLostCapture = useCallback((event: PointerEvent) => {
    const viewport = viewportRef.current;
    if (event.target === viewport && !viewport?.hasPointerCapture?.(event.pointerId)) {
      handlePointerUpRef.current(event);
    }
  }, [viewportRef]);

  const handlePointerUp = useCallback((event: PointerEvent) => {
    const pointers = activePointersRef.current;
    pointers.delete(event.pointerId);
    suppressedPointersRef.current.delete(event.pointerId);
    candidatePointersRef.current.delete(event.pointerId);

    if (pointers.size < 2) pinchStartRef.current = null;
    const remaining = Array.from(pointers.values());
    // Dropping from two fingers to one resumes as a plain drag, anchored at the finger left on
    // screen, instead of jumping by the distance between the old two-finger midpoint and it.
    if (remaining.length === 1) lastPointRef.current = remaining[0];

    if (pointers.size === 0) {
      window.removeEventListener("pointermove", stablePointerMove);
      window.removeEventListener("pointerup", stablePointerUp);
      window.removeEventListener("pointercancel", stablePointerUp);
      window.removeEventListener("lostpointercapture", stableLostCapture);
      if (gestureMovedRef.current) commitView();
      gestureMovedRef.current = false;
    }

    const tap = tapCandidateRef.current;
    tapCandidateRef.current = null;
    // Only a genuine release ends a tap; a cancelled or lost pointer pairs with nothing.
    if (!tap || tap.pointerId !== event.pointerId || event.type !== "pointerup" || performance.now() - tap.time > DOUBLE_TAP_MAX_TAP_MS) {
      completedTapRef.current = null;
    } else if (tap.paired) {
      completedTapRef.current = null;
      // Swallows the second tap's click, which would otherwise activate the node it landed on.
      suppressActivationRef.current = true;
      zoomAtPoint((current) => clampZoomScale(current * DOUBLE_TAP_ZOOM_FACTOR, minScaleRef.current), event.clientX, event.clientY);
    } else {
      completedTapRef.current = { x: event.clientX, y: event.clientY, time: performance.now(), nodeKey: tap.nodeKey };
    }
  }, [stableLostCapture, stablePointerMove, stablePointerUp, commitView, zoomAtPoint]);
  useEffect(() => {
    handlePointerUpRef.current = handlePointerUp;
  }, [handlePointerUp]);

  const handlePointerDown = useCallback((event: React.PointerEvent) => {
    if (event.button !== 0) return;
    operationRef.current += 1;
    // A pointer landing on a toolbar/control is excluded from single-pointer pan (so
    // it doesn't fight that element's own click/hover/text-selection handling) but still tracked below — otherwise a
    // pinch that starts on top of content, the common case since the tree fills most of the screen,
    // would never be recognized as a pinch at all.
    const target = event.target as Element;
    const isInteractive = target.closest('.gtv-toolbar, .gtv-wheel-floating-controls, .gtv-zoom-controls, .gtv-branching-breadcrumb, input, select, textarea, a, [contenteditable="true"], button:not(.gtv-wheel-chip)') !== null;
    const nodeEl = target.closest("g.node, .gtv-wheel-chip, .gtv-root-label");
    const isNode = nodeEl !== null;
    // Root labels carry data-gtv-node-id; dots and chips carry id="group-<nodeId>".
    const nodeKey: unknown = nodeEl === null ? null : (nodeEl.getAttribute("data-gtv-node-id") ?? (nodeEl.id.startsWith("group-") ? nodeEl.id.slice("group-".length) : nodeEl));
    // In "modifier" mode one finger scrolls the page, so a touch pointer must neither pan (which
    // nudges the tree until the browser fires pointercancel) nor preventDefault the scroll.
    const isPageScrollTouch = wheelZoom === "modifier" && event.pointerType === "touch";

    const pointers = activePointersRef.current;
    const wasEmpty = pointers.size === 0;
    if (wasEmpty) {
      suppressActivationRef.current = false;
      gestureMovedRef.current = false;
    }
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    lastPointRef.current = { x: event.clientX, y: event.clientY };

    if (wasEmpty && event.pointerType === "touch" && !isInteractive) {
      const now = performance.now();
      const previous = completedTapRef.current;
      // The gap is measured from the first tap's release, as defer-click.ts does for node clicks.
      const near = previous !== null && now - previous.time <= DOUBLE_CLICK_DELAY_MS && Math.hypot(event.clientX - previous.x, event.clientY - previous.y) <= DOUBLE_TAP_MAX_DISTANCE_PX;
      // Two taps on one node are that node's own double-tap (defer-click): they neither zoom nor pair.
      if (previous !== null && near && nodeKey !== null && previous.nodeKey === nodeKey) {
        tapCandidateRef.current = null;
        completedTapRef.current = null;
      } else {
        // Cancels the first tap's pending node click before it fires, while the second tap is still down.
        if (near) cancelPendingActivationRef.current?.();
        tapCandidateRef.current = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, time: now, paired: near, nodeKey };
      }
    } else {
      tapCandidateRef.current = null;
      completedTapRef.current = null;
    }

    if (isInteractive || isPageScrollTouch) {
      suppressedPointersRef.current.add(event.pointerId);
    } else if (isNode) {
      candidatePointersRef.current.add(event.pointerId);
    } else {
      event.preventDefault();
    }

    if (wasEmpty) {
      window.addEventListener("pointermove", stablePointerMove);
      window.addEventListener("pointerup", stablePointerUp);
      window.addEventListener("pointercancel", stablePointerUp);
      window.addEventListener("lostpointercapture", stableLostCapture);
    }
  }, [stableLostCapture, stablePointerMove, stablePointerUp, wheelZoom]);

  const restore = options.viewportRestore;
  const restoreRevision = restore?.revision;
  const restoreX = restore?.viewport.x;
  const restoreY = restore?.viewport.y;
  const restoreZoom = restore?.viewport.zoom;
  useEffect(() => {
    if (restoreRevision === restoredRevisionRef.current || restoreRevision === undefined || restoreX === undefined || restoreY === undefined || restoreZoom === undefined) return;
    if (!Number.isFinite(restoreX) || !Number.isFinite(restoreY) || !Number.isFinite(restoreZoom) || restoreZoom <= 0) return;
    // Read at run time so a viewport attached at first commit queues the restore before the
    // renderers' first fit; `viewportElement` stays a dependency so a late attach re-runs it.
    if (!viewportRef.current) return;
    restoredRevisionRef.current = restoreRevision;
    const operation = ++operationRef.current;
    // Stop the previous interaction immediately, even while the viewport is hidden.
    zoomAnimationRef.current = null;
    // eslint-disable-next-line react-hooks/immutability -- cancel an in-flight animation
    centerAnimationRef.current = null;
    lastCenterRef.current = null;
    if (animationFrameIdRef.current !== null) cancelAnimationFrame(animationFrameIdRef.current);
    if (centerAnimationFrameIdRef.current !== null) cancelAnimationFrame(centerAnimationFrameIdRef.current);
    if (frameIdRef.current !== null) cancelAnimationFrame(frameIdRef.current);
    if (settleTimerRef.current !== null) clearTimeout(settleTimerRef.current);
    animationFrameIdRef.current = null;
    centerAnimationFrameIdRef.current = null;
    frameIdRef.current = null;
    settleTimerRef.current = null;
    releasePointers();
    activePointersRef.current.clear();
    suppressedPointersRef.current.clear();
    candidatePointersRef.current.clear();
    suppressActivationRef.current = false;
    gestureMovedRef.current = false;
    pinchStartRef.current = null;
    tapCandidateRef.current = null;
    completedTapRef.current = null;
    window.removeEventListener("pointermove", stablePointerMove);
    window.removeEventListener("pointerup", stablePointerUp);
    window.removeEventListener("pointercancel", stablePointerUp);
    window.removeEventListener("lostpointercapture", stableLostCapture);
    pendingRestoreRef.current = {
      viewport: { x: restoreX, y: restoreY, zoom: restoreZoom },
      revision: restoreRevision,
      frame: options.frameKey,
      operation,
    };
    if (measuredFrameRef.current === options.frameKey) retryFrameRef.current();

  }, [restoreRevision, restoreX, restoreY, restoreZoom, options.frameKey, options.selectedNodeId, viewportRef, viewportElement, commitView, stablePointerMove, stablePointerUp, releasePointers, stageRef, stableLostCapture]);

  useEffect(
    () => () => {
      cancelPulse();
      stageAnimationRef.current?.cancel();
      stageAnimationRef.current = null;
    },
    [cancelPulse],
  );

  // Covers the case handlePointerUp's own cleanup can't: the component unmounting mid-gesture
  // (route change, conditional render) before every pointer has lifted, which would otherwise
  // leave these window listeners attached and still calling setState after unmount.
  useEffect(() => {
    const pointers = activePointersRef.current;
    const suppressed = suppressedPointersRef.current;
    const candidates = candidatePointersRef.current;
    return () => {
      window.removeEventListener("pointermove", stablePointerMove);
      window.removeEventListener("pointerup", stablePointerUp);
      window.removeEventListener("pointercancel", stablePointerUp);
      window.removeEventListener("lostpointercapture", stableLostCapture);
      releasePointers();
      pointers.clear();
      suppressed.clear();
      candidates.clear();
      pinchStartRef.current = null;
      tapCandidateRef.current = null;
      completedTapRef.current = null;
      if (animationFrameIdRef.current !== null) cancelAnimationFrame(animationFrameIdRef.current);
      if (centerAnimationFrameIdRef.current !== null) cancelAnimationFrame(centerAnimationFrameIdRef.current);
      if (frameIdRef.current !== null) cancelAnimationFrame(frameIdRef.current);
      if (settleTimerRef.current !== null) clearTimeout(settleTimerRef.current);
    };
  }, [stablePointerMove, stablePointerUp, releasePointers, stageRef, stableLostCapture]);

  return {
    panX,
    panY,
    zoomScale,
    minScale,
    subscribeView,
    viewportSize,
    transform: `translate(${panX}px, ${panY}px) scale(${zoomScale})`,
    canZoomIn: zoomScale < ZOOM_MAX_SCALE,
    canZoomOut: zoomScale > minScale,
    zoomIn: () => zoomByButton(1),
    zoomOut: () => zoomByButton(-1),
    fitToFrame,
    centerOnElement,
    handlePointerDown,
    touchAction: wheelZoom === "modifier" ? "pan-y" : "none",
  };
}
