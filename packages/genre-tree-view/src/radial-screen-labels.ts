import * as d3 from "d3";
import { hideCollidingLabels } from "./pop-core-radial-layout";
import { createRadialLabel, radialLabelSpec, type RadialLabelSpec } from "./radial-label";
import type { ItemCountRange } from "./constants";
import type { GenreTreeNode } from "./types";
import type { PanZoomView, UsePanZoomResult } from "./use-pan-zoom";

/** A label's collision-pass result: its center in layout units and its anchor and font size. */
interface Placement {
  x: number;
  y: number;
  anchor: string;
  fontSize: number;
  hidden: boolean;
}

interface OverlayLabel {
  spec: RadialLabelSpec;
  group: SVGGElement;
  placement?: Placement;
  text?: SVGTextElement;
  hovered: boolean;
  hideTimer?: number;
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
  origin.selectAll<SVGGElement, unknown>("g.node, g.gtv-root-label").each(function () {
    const owner = d3.select(this);
    const isRoot = this.classList.contains("gtv-root-label");
    const group = d3.select(svg).append("g")
      .attr("class", owner.attr("class"))
      .attr("style", owner.attr("style"))
      .datum(owner.datum());
    const label: OverlayLabel = { spec: radialLabelSpec(this), group: group.node()!, hovered: false };
    labels.set(this, label);

    if (isRoot) {
      owner.attr("class", "gtv-root-label-anchor");
    } else {
      group.attr("data-gtv-node-id", (owner.datum() as d3.HierarchyNode<GenreTreeNode>).data.id);
    }
    // Both targets share the node's deferred-click state and its original panel anchor.
    // A root's text forwards its clicks to the chip through the same handlers.
    for (const event of isRoot ? ["click", "dblclick"] : ["click", "dblclick", "pointerenter", "mouseenter", "mouseleave"]) {
      const handler = owner.on(event);
      if (handler) group.on(event, handler.bind(this));
    }
    if (isRoot) return;

    // The label is no longer inside the owner, so the pointer can cross from the dot to its text. Both
    // targets share one grace period: entering either cancels the pending hide, leaving either schedules it.
    owner.on("mouseenter.label", () => revealLabel(label)).on("mouseleave.label", () => scheduleHide(label));
    d3.select(label.group).on("mouseenter.label", () => revealLabel(label)).on("mouseleave.label", () => scheduleHide(label));
  });

  let base: PanZoomView | undefined;
  let width = 0;
  let height = 0;
  let animation: Animation | undefined;

  // Positions are projected at the view of the last collision pass (`base`); the overlay transform
  // carries them to the current view, so a label mounted later on hover lands where the pass put it.
  const syncLabel = (label: OverlayLabel) => {
    const placement = label.placement;
    if (!placement || !base || (placement.hidden && !label.hovered)) {
      label.text?.remove();
      label.text = undefined;
      return;
    }
    if (!label.text) {
      label.text = createRadialLabel(label.spec);
      label.group.appendChild(label.text);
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
    d3.select(label.group).classed("gtv-label-owner-hover", true);
    syncLabel(label);
  };

  const scheduleHide = (label: OverlayLabel) => {
    window.clearTimeout(label.hideTimer);
    label.hideTimer = window.setTimeout(() => {
      label.hideTimer = undefined;
      label.hovered = false;
      d3.select(label.group).classed("gtv-label-owner-hover", false);
      syncLabel(label);
    }, 150);
  };

  const unsubscribe = subscribeView((view, settled) => {
    const viewport = svg.parentElement!;
    if (!base || (settled && (view.k !== base.k || viewport.clientWidth !== width || viewport.clientHeight !== height))) {
      width = viewport.clientWidth;
      height = viewport.clientHeight;
      base = view;
      hideCollidingLabels(d3, origin, range, view.k, (owner, dx, dy, anchor, fontSize, hidden) => {
        const label = labels.get(owner)!;
        const { x, y } = d3.select<SVGGElement, { x: number; y: number }>(owner).datum();
        label.placement = { x: x + dx, y: y + dy, anchor, fontSize, hidden };
        syncLabel(label);
      });
    }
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
