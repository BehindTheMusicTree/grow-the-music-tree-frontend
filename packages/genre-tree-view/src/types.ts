import type { ReactNode } from "react";

/** Second argument of `onSelectedNodeChange`: why the selection was cleared, when the wheel itself cleared it. */
export interface SelectedNodeChangeDetails {
  reason: "collapse";
}

export interface GenreTreeNode {
  /** Unique id of this occurrence in the tree; selection and callbacks identify occurrences by it. */
  id: string;
  parentId: string | null;
  /** Shared identity of a genre that appears under several parents: each occurrence keeps its own
   * `id` and `parentId` and carries the same `genreId`. Omit it for a genre with a single occurrence.
   * The wheel renderer's breadcrumb draws every occurrence's path when it is zoomed on one of them. */
  genreId?: string;
  name: string;
  /** Subtree total: this node's own items plus all its descendants'. Parents must already include
   * their children's counts — the library displays and sizes by this value as-is, never summing. */
  itemCount: number;
  /** Whether add-child, rename, delete and reparent actions apply to this node. Defaults to true. */
  actionable?: boolean;
  /** Meaningful only for a root's direct children: "core" (default when unset) marks the
   * required non-pop branch, "pop" marks the optional pop/crossover branch. Ignored everywhere
   * else. Only interpreted by GenreTreeWheelRadialPopCore. */
  side?: "core" | "pop";
  /** A root kept apart from the tree (e.g. an uncategorized bucket). No renderer reads it;
   * kept so existing data still type-checks. */
  detached?: boolean;
  /** Genre key (a wikidata QID or a synthetic "LOCAL:" key). Not read for colors. */
  wikidataId?: string | null;
  /** Stable grow genre id (`tmtg_…`) that survives wikidata id changes. Read on root nodes only, to
   * pick the root's fixed color (see getGenreTreeColorByTmtId); a root without it gets FALLBACK_ROOT_COLOR. */
  tmtId?: string | null;
  /** A grouping node that no item is filed under directly. Read by InfoPanel (badge); the wheel's
   * node labels ignore it. */
  umbrella?: boolean;
  /** Which scene a genre belongs to. GenreTreeWheelRadialPopCore draws an "underground" node and its
   * descendants in a darker shade of their usual color, over a darker background slice. */
  scene?: "commercial" | "underground";
  /** Greys the node (and the link into it) out without removing it, e.g. a genre outside the
   * selected artist's footprint. Purely visual: a muted node stays selectable and keeps its place
   * in the layout. Non-muted dots are drawn on their own, larger size scale, and muted dots never
   * hide a non-muted node's label. */
  muted?: boolean;
  /** A regional overview genre (e.g. "Music of France"). Only read by GenreNodeFamily, which lists
   * overview children after ordinary ones; the icon is the host's choice (`renderNodeIcon`). */
  isOverview?: boolean;
  /** Draws a root at the largest dot size whatever its itemCount, e.g. a collapsed branch whose count
   * no longer matches its visible content. Only read by GenreTreeWheelRadialPopCore, on root nodes. */
  forceMaxRootRadius?: boolean;
}

/** A genre drawn once however many parents it has, as in the merged renderer. */
export interface GenreGraphNode extends Omit<GenreTreeNode, "id" | "parentId" | "genreId" | "side"> {
  id: string;
  /** Root whose color the node takes; null draws it neutral. */
  colorRootId: string | null;
}

export interface GenreGraphLink {
  parentId: string;
  childId: string;
}

export type GenreTreePlayState = "playing" | "paused" | "loading";

/** The only view mode. It selects the Pop/Core radial layout (GenreTreeWheelRadialPopCore). */
export type GenreTreeViewMode = "pop-core";

export interface GenreTreeAction {
  key: string;
  icon: (node: GenreTreeNode) => ReactNode;
  label: (node: GenreTreeNode) => string;
  onClick: (event: React.MouseEvent, node: GenreTreeNode) => void;
  enabled?: (node: GenreTreeNode) => boolean;
  danger?: boolean;
  /** "primary" = inline icon-row action (old upload slot); "overflow" = kebab-menu action
   * (old rename/delete slot). Defaults to "overflow". */
  placement?: "primary" | "overflow";
}

/** How the mouse wheel drives an interactive renderer's pan/zoom viewport — see
 * `GenreTreeProps.wheelZoom`. */
export type WheelZoomMode = "always" | "modifier";

/** When the floating zoom in / zoom out / fit buttons show — see `GenreTreeProps.showZoomControls`. */
export type ZoomControlsVisibility = "auto" | "always" | "never";

/** The pan/zoom view as the content-space point shown at the viewport's center plus the scale —
 * independent of the container's pixel size, so a saved view lands on the same spot in any window. */
export interface GenreTreeViewport {
  x: number;
  y: number;
  zoom: number;
}

/** Fill and text color of a node as the tree draws it. */
export interface GenreNodeStyle {
  fill: string;
  textColor: string;
}

/** Resolves how the tree draws `node` — see `GenreTreeProps.onNodeStyleResolverChange`. */
export type GenreNodeStyleResolver = (node: GenreTreeNode) => GenreNodeStyle;

/** Screen area (in px, from the tree viewport's edges) that a host-owned panel covers. Centering a
 * selected node targets the rest of the viewport. */
export interface ObscuredInset {
  left?: number;
  right?: number;
  bottom?: number;
}

export interface GenreTreeProps {
  nodes: GenreTreeNode[];
  /** Optional total for the current itemCount metric. When provided, node sizes use a fixed
   * logarithmic domain from zero to this total, so filtering recalculates each node's size against
   * the filtered total. The total must use the same metric as GenreTreeNode.itemCount. */
  itemCountScaleMax?: number;
  /** Full node count used to adapt maximum node/dot size to visualization density. Defaults to
   * nodes.length. */
  nodeCountForSizing?: number;
  className?: string;
  playingNodeId?: string | null;
  playState?: GenreTreePlayState;
  /** Id of the node currently being reassigned to a new parent (owned by the consumer, since it can span multiple tree instances). */
  reparentingNodeId?: string | null;
  onPlayPause?: (nodeId: string) => void;
  onAddChild?: (parentId: string) => void;
  onRenameRequest?: (node: GenreTreeNode) => void;
  onDeleteRequest?: (node: GenreTreeNode) => void;
  /** Fired when the user clicks "Change parent" on a node — the consumer should set `reparentingNodeId` to this node's id. */
  onReparentRequest?: (node: GenreTreeNode) => void;
  /** Fired when the user picks a target node while `reparentingNodeId` is set. */
  onReparent?: (nodeId: string, newParentId: string) => void | Promise<void>;
  /** Fired when the user clicks a node's body (its dot, label or chip) —
   * anywhere but a toolbar/menu action or, while `reparentingNodeId` is set, the reparent-target
   * overlay. The library itself opens its own read-only info panel for the clicked node
   * alongside this callback; the consumer owns any additional selection state or highlighting. */
  onNodeClick?: (node: GenreTreeNode, event: MouseEvent) => void;
  /** Fired when the pointer enters a node, e.g. to prefetch whatever the consumer loads on click. */
  onNodeHover?: (node: GenreTreeNode) => void;
  /** Extra actions rendered alongside the built-in play/add-child/rename/delete/reparent set —
   * placement "primary" renders inline on the node (the upload slot from earlier versions used),
   * "overflow" (the default) renders in the kebab menu alongside rename/delete. */
  additionalActions?: (node: GenreTreeNode) => GenreTreeAction[];
  /** "always" (the default): the viewport captures every wheel event — any wheel/pinch zooms at
   * the cursor, drag pans (Google Maps style) — and all touch input. "modifier": only Ctrl/Meta+wheel (or a
   * trackpad pinch) zooms; a plain wheel and one-finger vertical touch scroll the page instead,
   * for trees embedded in a scrolling list. */
  wheelZoom?: WheelZoomMode;
  /** "auto" (the default) keeps only the fit button on touch screens (`pointer: coarse`), where
   * pinch and pan replace zoom in and zoom out; "always" and "never" force the buttons. The
   * `floatingControlsLeading` content stays visible either way. */
  showZoomControls?: ZoomControlsVisibility;
  /** Host content rendered in the floating controls box, beside the zoom buttons ("horizontal")
   * or above them ("vertical"). */
  floatingControlsLeading?: ReactNode;
  /** Shows a small spinner beside the zoom buttons (after a short delay, so fast operations don't
   * flash) and marks the tree `aria-busy`. Use it while the host is updating the tree in place. */
  busy?: boolean;
  /** Overrides which node is shown highlighted (with unrelated nodes/links dimmed) instead of the
   * renderer's own internally-tracked clicked node. Setting it also opens and centers the info panel
   * for that node — the same effect a direct click on it would have — swapping in its owning
   * root/sector first if needed. Leave unset to use the internal selection. */
  selectedNodeId?: string | null;
  /** Fired when a click on the tree changes the selected node, or with `null` when the selection is
   * cleared inside the tree (the host owns the panel's close button, so closing it does not fire this) — so a consumer driving `selectedNodeId` stays in sync. Not fired when
   * re-selecting the selected node, when following the consumer's own `selectedNodeId`, nor when the
   * consumer clears `selectedNodeId` to `null`/`undefined`. The detail panel itself is the host's. */
  onSelectedNodeChange?: (node: GenreTreeNode | null, details?: SelectedNodeChangeDetails) => void;
  /** Area the host's detail panel covers over the viewport right now, e.g. the pop/core region label
   * keeps out of it. */
  obscuredInset?: ObscuredInset;
  /** Area the host's detail panel will cover once open, so a selected node is centered in what stays
   * visible. Defaults to `obscuredInset`. Supply it when the panel is closed at the click: the panel
   * opens after the centering, so the current inset is still empty then. Centering reads it at the click,
   * before the host re-renders with the selection, so it must already hold the open coverage then.
   * A function is called at each centering; use it when the panel may mount together with the tree
   * (e.g. a selection from the URL), since a measured value is not ready yet then. */
  centeringInset?: ObscuredInset | (() => ObscuredInset);
  /** Change it to center the last centered node again with the current `centeringInset`, e.g. after the
   * host's panel shrinks. Ignored on mount, and when the view has moved since that centering. */
  centeringRevision?: string | number;
  /** Hands the host the function that styles a node exactly as this renderer draws it (solid vs.
   * tinted fill, text color), for the host's panel header and family chips. The reference is
   * stable and always reads the renderer's current state, so it does not change when styling inputs
   * do: recompute anything derived from it on selection change. Do not pass a `useState` setter
   * directly (React would call it as an updater); wrap it: `(r) => setResolver(() => r)`. */
  onNodeStyleResolverChange?: (resolver: GenreNodeStyleResolver) => void;
  /** Seeds the pan/zoom on mount, replacing the initial fit-to-frame and the centering on an
   * initial `selectedNodeId`. Read once; later changes are ignored. */
  defaultViewport?: GenreTreeViewport;
  /** Restores a viewport silently after the target frame has measurable geometry. Change
   * revision for each navigation, and supply its focus/selection in the same props update.
   * User interaction supersedes pending restoration. */
  viewportRestore?: { viewport: GenreTreeViewport; revision: string | number };
  /** Fired once a user-driven pan/zoom settles (drag, wheel, pinch, zoom/fit buttons, centering on
   * a clicked node) — not for the initial fit or for applying `defaultViewport`. */
  onViewportChange?: (viewport: GenreTreeViewport) => void;
}
