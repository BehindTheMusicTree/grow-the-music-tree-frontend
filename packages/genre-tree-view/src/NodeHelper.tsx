import ReactDOMServer from "react-dom/server";
import { PiGraphFill } from "react-icons/pi";
import * as d3 from "d3";

import { GenreTreeNode } from "./types";
import {
  ACCENT_COLOR,
  ACCENT_TEXT_COLOR,
  CORNER_RADIUS,
  calculateNodeDimensions,
  ItemCountRange,
} from "./constants";

type D3Node = d3.HierarchyNode<GenreTreeNode>;

/** Builds the hierarchical tree structure from a flat node list. Each node's `itemCount` is
 * already its subtree total (see `GenreTreeNode.itemCount`), so it is used as-is, never summed. */
export function buildTreeHierarchyStructure(d3Lib: typeof import("d3"), nodes: GenreTreeNode[]) {
  return d3Lib
    .stratify<GenreTreeNode>()
    .id((d) => d.id)
    .parentId((d) => d.parentId)(nodes);
}

/** Adds the "select as new parent" overlay to a node while a reparent is in progress. */
export function addReparentTargetOverlay(
  d3Lib: typeof import("d3"),
  parentNode: d3.Selection<SVGGElement, unknown, HTMLElement, unknown>,
  onReparentTargetSelect: (newParentId: string) => void,
  itemCountRange: ItemCountRange,
  // The overlay sits at the node's origin; a parent that carries no transform of its own (pop/core)
  // passes the node's position here.
  position?: { x: number; y: number },
) {
  const nodeId = (parentNode.datum() as D3Node).data.id;
  const nodeData = (parentNode.datum() as D3Node).data;
  const dimensions = calculateNodeDimensions(nodeData.itemCount, itemCountRange);

  let overlayGroup = parentNode.select<SVGGElement>("#select-as-new-parent-group-" + nodeId);
  if (overlayGroup.empty()) {
    overlayGroup = parentNode
      .append("g")
      .attr("id", "select-as-new-parent-group-" + nodeId)
      .attr("transform", position ? `translate(${position.x}, ${position.y})` : null)
      .style("cursor", "pointer")
      .on("mouseleave", function () {
        d3Lib.select(this).remove();
      });

    overlayGroup
      .append("rect")
      .attr("width", dimensions.WIDTH)
      .attr("height", dimensions.HEIGHT)
      .attr("x", -dimensions.WIDTH / 2)
      .attr("y", -dimensions.HEIGHT / 2)
      .attr("rx", CORNER_RADIUS)
      .attr("ry", CORNER_RADIUS)
      .attr("fill", ACCENT_COLOR);

    overlayGroup
      .append("foreignObject")
      .attr("width", dimensions.WIDTH)
      .attr("height", dimensions.HEIGHT)
      .attr("x", -dimensions.WIDTH / 2)
      .attr("y", -dimensions.HEIGHT / 2)
      .html(() =>
        ReactDOMServer.renderToString(
          <div className="gtv-reparent-target">
            <PiGraphFill size={20} color={ACCENT_TEXT_COLOR} />
            <div className="gtv-reparent-target-label" style={{ color: ACCENT_TEXT_COLOR }}>
              Select as new parent
            </div>
          </div>,
        ),
      )
      .on("click", function (_event: MouseEvent, d: unknown) {
        onReparentTargetSelect((d as D3Node).data.id);
      });
  }

  return overlayGroup;
}
