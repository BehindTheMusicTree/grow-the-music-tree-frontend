import { FieldList, PanelSection } from "@behindthemusictree/ui";
import { ReactNode, useMemo } from "react";

import { buildTreeIndex } from "./tree-index";
import { GenreNodeStyle, GenreNodeStyleResolver, GenreTreeNode } from "./types";

// Hosts only know the selected node's real count, not its relatives', so Family and Ancestors draw
// every node at one size instead of scaling by count.
const MINI_NODE_DIAMETER = 32;
const MINI_NODE_FONT_SIZE = 14;

/** Draws a node's icon in place of its dot in the Family mini tree. `null`, `undefined`, a boolean or
 * `""` keeps the dot, so `node.isOverview && <Icon />` works. */
export type GenreNodeIconRenderer = (node: GenreTreeNode) => ReactNode;

// React renders nothing for these, so they would leave an empty box instead of the dot.
const hasIcon = (icon: ReactNode) => icon != null && typeof icon !== "boolean" && icon !== "";

const byOverviewThenCount = (a: InfoPanelChild, b: InfoPanelChild) =>
  Number(!!a.node.isOverview) - Number(!!b.node.isOverview) || b.node.itemCount - a.node.itemCount;

/** A related node styled to match exactly how it renders as its own `gtv-node-rect` out in the
 * tree (solid vs. tinted fill, light vs. dark text). The styling is renderer-specific (e.g.
 * pop/core sector), so renderers expose it through `onNodeStyleResolverChange`. */
export interface InfoPanelChild extends GenreNodeStyle {
  node: GenreTreeNode;
}

export interface GenreNodeRelations extends GenreNodeStyle {
  node: GenreTreeNode;
  /** `null` for a root. */
  parentNode: InfoPanelChild | null;
  childNodes: InfoPanelChild[];
  /** Root-first, including the immediate parent. Empty for a root. */
  ancestorNodes: InfoPanelChild[];
}

/** The node, its parent, children and ancestors, each with the style the tree draws it with.
 * `null` while `nodeId` is null/unknown or `resolveStyle` has not been published yet. */
export function useGenreNodeRelations(
  nodes: readonly GenreTreeNode[],
  nodeId: string | null,
  resolveStyle: GenreNodeStyleResolver | null,
): GenreNodeRelations | null {
  const index = useMemo(() => buildTreeIndex(nodes), [nodes]);
  return useMemo(() => {
    const node = nodeId === null ? undefined : index.byId.get(nodeId);
    if (!node || !resolveStyle) return null;
    const styled = (target: GenreTreeNode): InfoPanelChild => ({ node: target, ...resolveStyle(target) });
    const parent = node.parentId === null ? undefined : index.byId.get(node.parentId);
    return {
      node,
      ...resolveStyle(node),
      parentNode: parent ? styled(parent) : null,
      childNodes: (index.childrenByParentId.get(node.id) ?? []).map(styled),
      ancestorNodes: index.ancestorsOf(node.id).map(styled),
    };
  }, [index, nodeId, resolveStyle]);
}

function miniNodeContent(
  target: GenreTreeNode,
  background: string,
  icon?: ReactNode,
) {
  return (
    <>
      {hasIcon(icon) ? (
        <span
          className="gtv-info-panel-mini-icon"
          style={{ color: background, width: MINI_NODE_DIAMETER, height: MINI_NODE_DIAMETER }}
        >
          {icon}
        </span>
      ) : (
        <span
          className="gtv-info-panel-mini-dot"
          style={{ background, width: MINI_NODE_DIAMETER, height: MINI_NODE_DIAMETER }}
        />
      )}
      <span className="gtv-info-panel-mini-label" style={{ fontSize: MINI_NODE_FONT_SIZE }}>
        {target.name}
      </span>
    </>
  );
}

interface NodeChipProps {
  related: InfoPanelChild;
  onSelectNode: (nodeId: string) => void;
  renderNodeIcon?: GenreNodeIconRenderer;
}

function NodeChip({ related, onSelectNode, renderNodeIcon }: NodeChipProps) {
  return (
    <button
      type="button"
      className="gtv-info-panel-child"
      title={related.node.name}
      onClick={() => onSelectNode(related.node.id)}
    >
      {miniNodeContent(related.node, related.fill, renderNodeIcon?.(related.node))}
    </button>
  );
}

/** The selected node itself: drawn like a relative, with a bolder ring, and not clickable. */
function CurrentNodeChip({
  node,
  fill,
  renderNodeIcon,
}: {
  node: GenreTreeNode;
  fill: string;
  renderNodeIcon?: GenreNodeIconRenderer;
}) {
  return (
    <span className="gtv-info-panel-child gtv-info-panel-mini-tree-current" title={node.name} aria-current="true">
      {miniNodeContent(node, fill, renderNodeIcon?.(node))}
    </span>
  );
}

export interface GenreNodeAncestorsProps extends GenreNodeStyle {
  /** The selected node, drawn at the end of the lineage. */
  node: GenreTreeNode;
  ancestorNodes: InfoPanelChild[];
  onSelectNode: (nodeId: string) => void;
}

/** Collapsible "Ancestors" section: the lineage from the root down to the selected node; renders
 * nothing for a root. */
export function GenreNodeAncestors({ node, fill, ancestorNodes, onSelectNode }: GenreNodeAncestorsProps) {
  if (ancestorNodes.length === 0) return null;
  return (
    <PanelSection title="Ancestors">
      <ul className="gtv-info-panel-children-list gtv-info-panel-ancestors-list">
        {ancestorNodes.map((ancestor) => (
          <li key={ancestor.node.id}>
            <NodeChip related={ancestor} onSelectNode={onSelectNode} />
          </li>
        ))}
        <li>
          <CurrentNodeChip node={node} fill={fill} />
        </li>
      </ul>
    </PanelSection>
  );
}

export interface GenreNodeFamilyProps extends GenreNodeStyle {
  node: GenreTreeNode;
  /** Every direct parent, stacked in the left column. */
  parentNodes: InfoPanelChild[];
  childNodes: InfoPanelChild[];
  /** Fired with the id of the parent or child chip that was clicked. */
  onSelectNode: (nodeId: string) => void;
  /** Draws a chip's icon (parent, node or child) in place of its dot, at the dot's size, with the
   * node's fill as CSS `color` (for `currentColor` icons). See `GenreNodeIconRenderer` for the values
   * that keep the dot. The selected node's thicker ring belongs to the dot: an icon draws none. */
  renderNodeIcon?: GenreNodeIconRenderer;
}

/** Collapsible "Family" section: a mini tree in three fixed columns (parents, node, children), all
 * starting on one row so the node stays in view whatever the number of children.
 * Children are sorted by `itemCount`, with `isOverview` children after the others. */
export function GenreNodeFamily({
  node,
  fill,
  parentNodes,
  childNodes,
  onSelectNode,
  renderNodeIcon,
}: GenreNodeFamilyProps) {
  const sortedChildNodes = [...childNodes].sort(byOverviewThenCount);
  const nodeClassName = [
    "gtv-info-panel-mini-tree-node",
    parentNodes.length > 0 && "gtv-info-panel-mini-tree-node--has-parent",
    childNodes.length > 0 && "gtv-info-panel-mini-tree-node--has-child",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <PanelSection title="Family">
      <div className="gtv-info-panel-mini-tree">
        {parentNodes.length > 0 && (
          <ul className="gtv-info-panel-mini-tree-parent" aria-label="Parents">
            {parentNodes.map((parent) => (
              <li key={parent.node.id}>
                <NodeChip related={parent} onSelectNode={onSelectNode} renderNodeIcon={renderNodeIcon} />
              </li>
            ))}
          </ul>
        )}
        <div className={nodeClassName}>
          <CurrentNodeChip node={node} fill={fill} renderNodeIcon={renderNodeIcon} />
        </div>
        <span className="gtv-info-panel-mini-tree-children-title">
          {childNodes.length} {childNodes.length <= 1 ? "child" : "children"}
        </span>
        {childNodes.length > 0 && (
          <ul className="gtv-info-panel-mini-tree-children" aria-label="Children">
            {sortedChildNodes.map((child) => (
              <li key={child.node.id}>
                <NodeChip related={child} onSelectNode={onSelectNode} renderNodeIcon={renderNodeIcon} />
              </li>
            ))}
          </ul>
        )}
      </div>
    </PanelSection>
  );
}

export interface GenreNodeItemCountProps {
  node: GenreTreeNode;
  /** Caption for the count, e.g. "Tracks". */
  label: string;
}

export function GenreNodeItemCount({ node, label }: GenreNodeItemCountProps) {
  return (
    <FieldList items={[{ label, value: node.itemCount }]} />
  );
}
