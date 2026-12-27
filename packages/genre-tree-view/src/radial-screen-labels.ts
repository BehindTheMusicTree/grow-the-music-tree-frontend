import * as d3 from "d3";
import { hideCollidingLabels } from "./pop-core-radial-layout";
import { createRadialLabel, radialLabelSpec, type RadialLabelSpec } from "./radial-label";
import type { Box } from "@behindthemusictree/ui";
import type { ItemCountRange } from "./constants";
import type { PanZoomView, PanZoomViewListener, UsePanZoomResult } from "./use-pan-zoom";

/** A label's collision-pass result: its center in layout units and its anchor and font size. */
interface Placement {
  x: number;
  y: number;
  anchor: string;
  fontSize: number;
  hidden: boolean;
  /** The label's text reach in wheel coordinates, used to test it against the mounted window. */
  box: Box;
}

type Handler = (this: SVGGElement, event: Event, datum: unknown) => void;

interface OverlayLabel {
  spec: RadialLabelSpec;
  owner: SVGGElement;
  /** Position in the owner order, which the mirror groups keep as their paint order. */
  index: number;
  isRoot: boolean;
  nodeId?: string;
  /** A centered root label's `data-gtv-root-id`, mirrored like `nodeId`. */
  rootId?: string;
  className: string | null;
  style: string | null;
  datum: unknown;
  /** The owner's own listeners, re-bound to each mirror group while it is mounted. */
  handlers: { event: string; handler: Handler }[];
  placement?: Placement;
  /** Mirror group and text, mounted only while the label is needed (see syncLabel). */
  group?: SVGGElement;
  text?: SVGTextElement;
  /** Whether the label's text is mounted for the viewport (collision-visible and inside the window). */
  inWindow: boolean;
  hovered: boolean;
  hideTimer?: number;
}

/** Visible labels within this many CSS pixels of the viewport keep their text mounted, so a pan reveals
 * them without waiting for a refresh. Labels outside the window hold no text element at all. */
const OVERSCAN_PX = 256;
/** A refresh is due once the viewport comes within this many CSS pixels of the mounted window's edge. */
const REFRESH_GUARD_PX = 128;

/** The wheel-coordinate rectangle the viewport shows at `view`, grown by `marginPx` on each side.
 * Undefined until the viewport has a measured size. */
function viewWindow(view: PanZoomView, width: number, height: number, marginPx: number): Box | undefined {
  if (width === 0 || height === 0) return undefined;
  return {
    x0: (-marginPx - view.x) / view.k - width / 2,
    x1: (width + marginPx - view.x) / view.k - width / 2,
    y0: (-marginPx - view.y) / view.k - height / 2,
    y1: (height + marginPx - view.y) / view.k - height / 2,
  };
}

function intersects(a: Box, b: Box): boolean {
  return a.x0 <= b.x1 && a.x1 >= b.x0 && a.y0 <= b.y1 && a.y1 >= b.y0;
}

/** The collision box estimates text width at 0.6 em per glyph, while wide glyphs can take up to 1 em. Windowing
 * pads the box by that worst-case overrun on each side, so glyphs never stay visible after their text unmounts. */
const GLYPH_OVERRUN_EM = 0.4;

function textReach(box: Box, text: string, fontSize: number): Box {
  const pad = text.length * fontSize * GLYPH_OVERRUN_EM;
  return { x0: box.x0 - pad, x1: box.x1 + pad, y0: box.y0, y1: box.y1 };
}

/** A mounted window needs replacing when the viewport nears its edge, or when zooming has projected it
 * far beyond the viewport (its labels would then cost more than the viewport shows). */
function windowNeedsRefresh(covered: Box | undefined, view: PanZoomView, width: number, height: number, inner: Box): boolean {
  if (!covered) return true;
  const guard = REFRESH_GUARD_PX / view.k;
  const inside = inner.x0 >= covered.x0 + guard && inner.x1 <= covered.x1 - guard
    && inner.y0 >= covered.y0 + guard && inner.y1 <= covered.y1 - guard;
  const oversized = (covered.x1 - covered.x0) * view.k > 2 * (width + 2 * OVERSCAN_PX)
    || (covered.y1 - covered.y0) * view.k > 2 * (height + 2 * OVERSCAN_PX);
  return !inside || oversized;
}

/** The pivot of the radial stage sits at 50% of each viewport dimension. Store the
 * settled projection in CSS pixels so Android can merge even the fitted wheel's text.
 * Only visible labels hold a text element; a hidden one is mounted while its owner is hovered. */
export function mountRadialScreenLabels(
  origin: d3.Selection<SVGGElement, unknown, null, undefined>,
  svg: SVGSVGElement,
  range: ItemCountRange,
  subscribeView: UsePanZoomResult["subscribeView"],
) {
  const labels = new Map<SVGGElement, OverlayLabel>();
  const ordered: OverlayLabel[] = [];
  origin.selectAll<SVGGElement, unknown>("g.node, g.gtv-root-label").each(function () {
    const owner = d3.select(this);
    const isRoot = this.classList.contains("gtv-root-label");
    // Both targets share the node's deferred-click state and its original panel anchor.
    // A root's text forwards its clicks to the chip through the same handlers.
    const handlers: OverlayLabel["handlers"] = [];
    for (const event of isRoot ? ["click", "dblclick"] : ["click", "dblclick", "pointerenter", "mouseenter", "mouseleave"]) {
      const handler = owner.on(event) as Handler | null;
      if (handler) handlers.push({ event, handler });
    }
    const label: OverlayLabel = {
      spec: radialLabelSpec(this),
      owner: this,
      index: ordered.length,
      isRoot,
      nodeId: isRoot ? (owner.datum() as { id: string }).id : (owner.datum() as { data: { id: string } }).data.id,
      rootId: owner.attr("data-gtv-root-id") ?? undefined,
      className: owner.attr("class"),
      style: owner.attr("style"),
      datum: owner.datum(),
      handlers,
      inWindow: false,
      hovered: false,
    };
    labels.set(this, label);
    ordered.push(label);

    if (isRoot) {
      owner.attr("class", "gtv-root-label-anchor");
      return;
    }
    // The label is no longer inside the owner, so the pointer can cross from the dot to its text. Both
    // targets share one grace period: entering either cancels the pending hide, leaving either schedules it.
    owner.on("mouseenter.label", () => revealLabel(label)).on("mouseleave.label", () => scheduleHide(label));
  });

  let base: PanZoomView | undefined;
  let width = 0;
  let height = 0;
  // The wheel-coordinate window whose labels are mounted; undefined while the viewport is unmeasured.
  let covered: Box | undefined;
  let animation: Animation | undefined;

  // Positions are projected at the view of the last collision pass (`base`); the overlay transform
  // carries them to the current view, so a label mounted later on hover lands where the pass put it.
  // A label holds a mirror group and text only while it is needed, so a dot that never shows its label
  // costs no DOM. Groups stay in owner order, so overlapping labels paint and hit-test as before.
  const mountGroup = (label: OverlayLabel) => {
    const group = document.createElementNS(svg.namespaceURI, "g") as SVGGElement;
    const mirror = d3.select(group)
      .attr("class", label.className)
      .attr("style", label.style)
      .datum(label.datum);
    if (label.nodeId !== undefined) mirror.attr("data-gtv-node-id", label.nodeId);
    if (label.rootId !== undefined) mirror.attr("data-gtv-root-id", label.rootId);
    for (const { event, handler } of label.handlers) {
      mirror.on(event, (e: Event, datum: unknown) => handler.call(label.owner, e, datum));
    }
    if (!label.isRoot) {
      mirror
        .on("mouseenter.label", () => revealLabel(label))
        .on("mouseleave.label", () => scheduleHide(label));
    }
    let next: SVGGElement | null = null;
    for (let i = label.index + 1; i < ordered.length && !next; i++) next = ordered[i].group ?? null;
    svg.insertBefore(group, next);
    label.group = group;
  };

  const unmountGroup = (label: OverlayLabel) => {
    label.group?.remove();
    label.group = undefined;
    label.text = undefined;
  };

  const syncLabel = (label: OverlayLabel) => {
    const placement = label.placement;
    if (!placement || !base || (!label.hovered && (placement.hidden || !label.inWindow))) {
      unmountGroup(label);
      return;
    }
    if (!label.group) mountGroup(label);
    d3.select(label.group!).classed("gtv-label-owner-hover", label.hovered);
    if (!label.text) {
      label.text = createRadialLabel(label.spec);
      label.group!.appendChild(label.text);
    }
    d3.select(label.text)
      .attr("x", base.x + (width / 2 + placement.x) * base.k)
      .attr("y", base.y + (height / 2 + placement.y) * base.k)
      .attr("text-anchor", placement.anchor)
      .style("font-size", `${placement.fontSize * base.k}px`)
      .classed("gtv-node-label--hidden", placement.hidden);
  };

  const revealLabel = (label: OverlayLabel) => {
    window.clearTimeout(label.hideTimer);
    label.hideTimer = undefined;
    label.hovered = true;
    syncLabel(label);
  };

  const scheduleHide = (label: OverlayLabel) => {
    window.clearTimeout(label.hideTimer);
    label.hideTimer = window.setTimeout(() => {
      label.hideTimer = undefined;
      label.hovered = false;
      syncLabel(label);
    }, 150);
  };

  // Mounts the text of collision-visible labels inside the window around `view`, unmounting the rest.
  const refreshWindow = (view: PanZoomView) => {
    covered = viewWindow(view, width, height, OVERSCAN_PX);
    for (const label of labels.values()) {
      if (!label.placement) continue;
      const inWindow = !label.placement.hidden && (!covered || intersects(label.placement.box, covered));
      if (inWindow !== label.inWindow) {
        label.inWindow = inWindow;
        syncLabel(label);
      }
    }
  };

  const unsubscribe = subscribeView((view, settled) => {
    const viewport = svg.parentElement!;
    if (!base || (settled && (view.k !== base.k || viewport.clientWidth !== width || viewport.clientHeight !== height))) {
      width = viewport.clientWidth;
      height = viewport.clientHeight;
      base = view;
      covered = viewWindow(view, width, height, OVERSCAN_PX);
      hideCollidingLabels(d3, origin, range, view.k, (owner, dx, dy, anchor, fontSize, hidden, box) => {
        const label = labels.get(owner)!;
        const { x, y } = d3.select<SVGGElement, { x: number; y: number }>(owner).datum();
        const reach = textReach(box, label.spec.text, fontSize);
        label.placement = { x: x + dx, y: y + dy, anchor, fontSize, hidden, box: reach };
        label.inWindow = !hidden && (!covered || intersects(reach, covered));
        syncLabel(label);
      });
    }
    const inner = viewWindow(view, width, height, 0);
    if (inner && windowNeedsRefresh(covered, view, width, height, inner)) refreshWindow(view);
    const ratio = view.k / base.k;
    const transform = `translate(${view.x - base.x * ratio}px, ${view.y - base.y * ratio}px) scale(${ratio})`;
    // Hold one compositor animation across frames, as usePanZoom does for the stage.
    const frames = [{ transform }, { transform }];
    if (animation) (animation.effect as KeyframeEffect).setKeyframes(frames);
    else if (svg.animate) animation = svg.animate(frames, { duration: Infinity, fill: "forwards" });
    else svg.style.transform = transform;
  });
  return () => {
    unsubscribe();
    animation?.cancel();
    // A pending hide must not fire on a detached overlay, and a stale owner must not schedule one again.
    for (const [owner, label] of labels) {
      window.clearTimeout(label.hideTimer);
      d3.select(owner).on("mouseenter.label", null).on("mouseleave.label", null);
    }
    svg.replaceChildren();
  };
}

/** `mountRadialScreenLabels` with its view held back: the first placement waits for `release`, called
 * once the commit's fit is applied. A subscription replays the pre-fit view synchronously, and placing
 * labels there costs a full pass the fit replaces. */
export function mountHeldRadialScreenLabels(
  origin: Parameters<typeof mountRadialScreenLabels>[0],
  svg: SVGSVGElement,
  range: ItemCountRange,
  subscribeView: UsePanZoomResult["subscribeView"],
) {
  let holdingView = true;
  let heldListener: PanZoomViewListener | undefined;
  const unmount = mountRadialScreenLabels(origin, svg, range, (listener) => {
    heldListener = listener;
    const unsubscribe = subscribeView((view, settled) => {
      if (!holdingView) listener(view, settled);
    });
    return () => {
      heldListener = undefined;
      unsubscribe();
    };
  });
  /** Delivers the view as it is now, then follows it. */
  const release = () => {
    holdingView = false;
    const listener = heldListener;
    if (!listener) return;
    let current: PanZoomView | undefined;
    subscribeView((view) => {
      current = view;
    })();
    if (current) listener(current, true);
  };
  return { release, unmount };
}
