# Architecture

## Workspace

Two members of the repository's pnpm workspace:

- `packages/genre-tree-view` — the library, consumed from its sources (Vitest tests).
- `apps/genre-tree-view-playground` — a Vite app for manually exercising the component against mock data; not
  published, depends on the library via `workspace:*`.
  Its pop/core wheel loads `fixture=world` (default, 18,934 rows) or the frozen `fixture=control` (1,739 rows, the gesture budgets); `playground-fixture.ts` resolves the choice once at boot.
  `?merged` draws the merged layout on a small shared DAG (`fixtures/merged-graph.json`) and `?merged=world` on the World fixture merged by genre, checked by `browser/merged-layout.spec.ts`.
  `browser/world-first-render.spec.ts` guards the first render of the unfolded World wheel; a PR that improves that render lowers its ceilings.

## Two layouts of the genre graph

A genre with several parents is drawn either once per classification path (`GenreTreeWheelRadialPopCore`, fed one node per occurrence) or once in total with every parent link (`GenreTreeMergedRadial`, fed `GenreGraphNode` and `GenreGraphLink`). Neither picks a preferred parent.

- `GenreTreeMergedRadial.tsx` renders the merged graph; `merged-radial-layout.ts` is its pure layout. Links are batched into one path per color, with one overlay path for the selected genre's ancestor links, and only merged roots and the focused genre are keyboard buttons.
- It shares with the pop/core wheel `use-collapsible-root.ts` (the fold, auto-unfold and clearing on fold), `use-fit-labels.ts` (cached label fitting) and `mountHeldRadialScreenLabels` in `radial-screen-labels.ts`.

## The pop/core wheel

`GenreTreeWheelRadialPopCore.tsx` (implemented by `WheelRadialPopCoreCore` in
`GenreTreeWheelRadialPopCoreBase.tsx`) distributes the root genres of a forest around a wheel, every
root developed at once, and applies one shared pan/zoom transform (`use-pan-zoom.ts`) to the wheel
and its subtrees.

- **Viewport**: `defaultViewport` / `onViewportChange` expose the pan/zoom as a `GenreTreeViewport`
  (content-space center `x`,`y` + `zoom`, independent of the container's pixel size —
  `viewToViewport` / `viewportToView` in `zoom-pan.ts`). `defaultViewport` is a mount-only seed: the
  first `fitToFrame` in `use-pan-zoom.ts` applies it (zoom clamped to the fitted min scale) instead of
  fitting. `viewportRestore` queues an explicitly revisioned viewport until the target frame's
  content and viewport are measurable. Hosts provide related focus, selection and restoration in
  the same props update, with a new revision per navigation. A successful measurement updates
  bounds and zoom limits, then chooses restoration, pending selection centering, initial frame
  fit, or preservation of the current view. Repeated measurements never refit a handled frame.
  User gestures, node clicks and explicit Fit supersede pending restoration. Automatic selection
  synchronization does not center over the restored selection; a new selection can center normally.
  The mount-only `defaultViewport` seed retains its existing centering guard. Restoration adds no
  timed guard. Resize and restoration do not emit `onViewportChange`.
- **Ring**: each root's angular width is proportional to its own subtree's node count
  (`computeRadialLayout` in `radial-wheel-geometry.ts`). Clicking a chip re-lays-out the ring so that
  root lands on the right, recalculating every other root's angle.
- **Core and pop branches**: each root's direct children optionally split into any number of "core"
  children and any number of "pop" children (`GenreTreeNode.side`, see `pop-core-split.ts`). The
  outward branches are the core children only, one subtree per child, laid out by
  `core-radial-layout.ts` and drawn with straight links by `renderPopSubtree`
  (`pop-core-radial-layout.ts`) into the root's `<g class="gtv-wheel-core-sector"
  data-gtv-root-id="{rootId}">` inside the shared `<svg class="gtv-wheel-pop-layer">`, one
  `.gtv-wheel-core-branch` per child. Each pop child renders as a second tree fanned out *inside* the
  wheel's own circle (same angular sector, one `.gtv-wheel-pop-branch` per child) with the pop layout.
  A root's wedge is subdivided across its branches proportionally to each branch's subtree size
  (`subdivideWedge` in `radial-wheel-geometry.ts`). A core branch's layout is stretched by at most
  `MAX_WEDGE_STRETCH`; the angle left over goes into even gaps between the first branching node's
  children (`layoutWedge`'s `"between-children"` slack), so the subtree reaches both edges of its
  branch's wedge instead of leaving an empty gutter at the sector border. The circle grows past its
  normal floor to fit the largest core or pop subtree, whichever reaches deepest.
- **Center**: the pivot renders a full interactive chip — the same
  `.gtv-wheel-chip-anchor`/`.gtv-wheel-chip` markup and styling as a ring root chip — for the root
  named exactly `"Mainstream Pop"` — required to exist among `nodes`, or the component throws — and
  that root (plus its own descendants, if any) is excluded from the ring's own chips. Its subtree, if
  any, is always expanded (no toggle); the center chip clicks like a ring root chip (centers on it,
  opens the info panel). Its direct children spread around a full-circle invisible **mainstream pop
  root circle** proportional to each child's own subtree size, with deeper descendants radiating
  further out and staying within the **mainstream pop outer circle**, via
  `computeCenterRadialLayout` in `pop-core-radial-layout.ts`, drawn by the same `renderPopSubtree`.
  The wheel's own edge — the **core root circle**, where ring root chips sit — grows only when that
  subtree's outer radius plus `POP_CORE_NODE_CLEARANCE` (17.5% of `MAX_NODE_WIDTH`) and
  `POP_SUBTREE_OUTER_MARGIN` would overlap the ring roots' chip clearance.
- **Modules**:
  - `NodeHelper.tsx` — `buildTreeHierarchyStructure` turns the flat `GenreTreeNode[]` into a d3
    hierarchy; `addReparentTargetOverlay` draws the reparent target.
  - `root-grouping.ts` — `groupNodesByRoot` partitions the flat node list into per-root subtrees.
  - `tree-index.ts` — `buildTreeIndex` builds, in one pass, the by-id, children-by-parent,
    root-id and ancestor lookups; `use-tree-index.ts`'s `useTreeIndex` memoizes it per `nodes`
    identity, so the renderer never rescans `nodes` per lookup.
  - `radial-wheel-geometry.ts` — ring and wedge angle math; `WheelBackdrop.tsx` draws the sector
    washes, underground rings and dividers, clipped by `.gtv-wheel-container`'s `overflow: hidden`
    at the real frame edge under any pan/zoom.
  - `constants.ts` — shared sizing/color constants (node dimensions, font sizing by item count,
    wheel radius, rotation easing/timing). `getGenreNodeStyle` gives every node (chip, dot,
    info-panel header) a fill/text color that depends only on the full tree, so a genre keeps its
    color in every zoom frame.
  - `pop-core-frame.ts` — `resolvePopCoreFrame` picks the pop-core wheel's center node (the
    "Mainstream Pop" root, or a focused node's only pop child, else the focused node itself) and its
    ring nodes, so `focusNodeId` can render any subtree as its own wheel; `isZoomableNode` is the
    rule for which nodes may be that focus (any node with children).
    `GenreTreeWheelRadialPopCoreBase.tsx` offers "Zoom in" on every zoomable node's info panel (which stays open on the zoomed node),
    the same zoom on a node or chip double-click — or double-tap, which `defer-click.ts` detects itself as a second
    click on the same target within `DOUBLE_CLICK_DELAY_MS`, since touch browsers don't reliably fire `dblclick`; pop-core
    shares one deferred click across chips, dots and labels, so a click on one node cancels another node's pending click, and,
    while focused, the `@behindthemusictree/ui` `Breadcrumb` (placed by `.gtv-wheel-breadcrumb`): one top-centre trail
    (its top is `--gtv-breadcrumb-top`, default `0.75rem`, for hosts that float controls over the top edge; a host may instead pass `renderBreadcrumb` to place the same unpositioned trail in its own layout, or hide it by returning null) of a Home crumb (a house, or the host's `breadcrumbHomeIcon`), every zoomable ancestor view (the middle collapses behind "…" past
    three) and the current view, which opens its info panel. When the focused genre has several occurrences (`TreeIndex.occurrencesOf`), it is a `BranchingBreadcrumb` of every occurrence's path instead (class `gtv-branching-breadcrumb`, which `use-pan-zoom.ts` leaves to its own scrolling; ctrl/meta+wheel zooms its tree, and when `renderBreadcrumb` places it outside the viewport, `portalBreadcrumbClass` marks it so that only its own tree answers). A selection outside the current frame refocuses on its top-level root (the whole tree
    for Mainstream Pop's lineage or a root itself).
  - `pop-core-split.ts` — `splitRootGroupBySide` partitions one root group's nodes into its core
    and pop branches; a root may have any number of core and pop direct children, each becoming its
    own branch.
  - `pop-core-radial-layout.ts` — self-contained polar tree layout/render module (angle + radius
    per node, node/link DOM construction, `renderPopSubtree`) for the pop subtrees and the center
    "Mainstream Pop" subtree.
  - `core-radial-layout.ts` — the polar layout counterpart for each root's outward-developing
    branch (`buildCoreHierarchy`, `computeCoreRadialLayout`, `calculateCoreSubtreeRadialExtent`),
    rendered via `renderPopSubtree`, so core and pop branches share the same node/link DOM
    construction and only differ in the layout math that produces each node's angle/radius.
  - `collapsibleRootId` (`GenreTreeWheelRadialPopCore` only): a ring root (a top-level root such as World Music in the regional fixture, never the center "Mainstream Pop") that folds. Folded (default, `collapsibleRootCollapsed` true; uncontrolled seeded by `defaultCollapsibleRootCollapsed`): its chip and label are drawn, its descendants are not. Expanded: no chip; its direct children sit on the ring as the top of their core branches, its descendants one step out, and its name is drawn as a label centered in its sector (`centered` in `RootLabelDatum`, `data-gtv-root-id`, `id="gtv-root-label-<id>"`, no dot obstacle), clickable like the chip (`onNodeClick`/selection; the consumer owns the fold button). A selection or a focus inside the subtree expands it automatically (read from the `selectedNodeId`/`focusNodeId` props, not the panel) and reports it through `onCollapsibleRootCollapsedChange(false)` only when it was folded. Folding clears a selected descendant with `onSelectedNodeChange(null, { reason: "collapse" })` and a focused one with `onFocusChange(null, "collapse")`. Ignored when it isn't a top-level root of `nodes`. Descendants keep their sizes: only the ring is projected (`withoutRootDescendants`), the layout stays on the full tree.
  - `bottomRootId` (`GenreTreeWheelRadialPopCore` only): anchors one ring root's sector at 180deg (`computeRadialLayout(…, bottomIndex, BOTTOM_ANGLE)`); its chip clicks still fire `onRootSelect` but never rotate the ring, and its chip stays on the sector bisector (`chipOffsetDeg: 0`). An id that is not a ring root keeps the default landing at 90deg.
  - `GenreTreeNode.scene`: `GenreTreeWheelRadialPopCoreBase` draws an `"underground"` node and its descendants in a darker shade (`shadeSurface`, `UNDERGROUND_DARKEN_RATIO`); its zone (`gtv-wheel-scene-sector`, `SCENE_SECTOR_OUTER_RADIUS`) out to the wheel's edge is juxtaposed with, not layered over, the root's sector: `WheelBackdrop` cuts it out of the sector path (evenodd, span bounded by `clampSpanToSector`) and fills it with one color, `getSceneWashFill`; a muted root gives every zone `MUTED_SECTOR_FILL`, so all muted areas share one grey; a parent whose children switch between an underground subtree and a non-underground one is placed on that zone boundary (`sceneBoundaryAnchor`, used by `measureWedge` and `layoutWedge` only for core wedges via `anchorOnSceneBoundaries`; pop hierarchies draw no zones), the edge `computeUndergroundSceneSpans` draws; a root with a single core branch whose top node sits on such a boundary (the first branching node, `hasSceneBoundary`) moves its chip onto that edge (`computeRootChipOffsetDegrees`, clamped only by its sector), and its pop wedge follows that axis only as far as its measured need allows (`computeRootWedgeAxes`), so pop nodes are never crowded.
- **Layout vs. size metric**: radial layouts (wedge measurement, ring radius, root sectors, positions) depend on tree topology only, every node reserving the fixed `NODE_LAYOUT_SLOT_RADIUS`. `itemCount` drives rendering only (dot radius, fonts, border widths, label rank), so switching the size metric never moves nodes. A root with `forceMaxRootRadius` is drawn at the largest dot size while keeping its own `itemCount` for labels and info panels.
- **`itemCount` contract**: every node's `itemCount` is a subtree total (itself plus all descendants),
  supplied by the consumer. `buildTreeHierarchyStructure` only stratifies, and the renderers, root chips
  and info panel read `itemCount` as-is — nothing rolls counts up.
- **Node selection and the host-owned detail panel**: the library no longer draws a panel. Each
  renderer owns one `useNodeInfoPanel({ selectedNodeId, onSelectedNodeChange })` instance
  (`use-node-info-panel.ts`), so a click, a controlled
  `selectedNodeId` or a cleared one (`null`/`undefined`) drives selection, and `onSelectedNodeChange`
  fires only for user actions — a controlled selection never echoes back — except the wheel clearing a selection inside a folded `collapsibleRootId`, which passes `{ reason: "collapse" }` as second argument (`SelectedNodeChangeDetails`). The pop-core wheel drops a
  selection whose node isn't drawn in the current focus frame.
  The detail panel is the single `DetailPanel` shell from `@behindthemusictree/ui`, mounted by the host
  as a sibling of the tree. Two contracts connect them:
  - `obscuredInset` (`{ left?, right?, bottom? }`, px): the area the host's panel covers now. The pop-core
    region label avoids it.
  - `centeringInset` (same shape, or a function returning it): the area the panel will cover once open. `usePanZoom` centers a clicked
    node in the space that remains (`centerOnElement`). Defaults to `obscuredInset`. Pass it when the panel
    is closed at the click, since the panel opens after the centering. Centering reads it at the click,
    before the host re-renders with the selection, so the value must already hold then. A function is called at
    each centering: use it when the panel may mount together with the tree (a selection from the URL), before
    the host has measured it.
  - `centeringRevision`: the host changes it to center the last centered node again with the current
    `centeringInset`, e.g. after its panel shrinks. `usePanZoom` ignores it on mount and once the view has moved
    since that centering (a gesture, a zoom button, a viewport restore or a fit to a new frame).
  - `onNodeStyleResolverChange`: each renderer publishes once a stable `(node) => { fill, textColor }`
    (`use-expose-node-style.ts`) so the host's panel colors a node exactly like the tree does.
  `GenreNodeAncestryGraph` renders a supplied graph of direct parent-to-child edges in an
  Ancestors section. Its input is a connected, acyclic graph rooted at the selected genre,
  with unique genre IDs. Shared ancestors occur once, all parentless genres share the top row,
  and the selected genre is alone at the bottom. Direct links that skip rows descend straight
  from their parent when the way is clear. Otherwise they take the S shape of adjacent-row links, finished
  high enough to pass beside the intervening nodes, then drop straight into the child; a side lane is used
  only when a node is in the way of that drop.
  Nodes share Family's circular markers and labels. Incoming curves meet the upper arc of the marker;
  side lanes use Bézier bends at distinct heights, the longest closest to the node.
  Cards within a row are ordered to reduce link crossings (`ancestry-ordering.ts`): barycenter sweeps over
  parents and children, then swaps of adjacent cards, scored by a crossing count that mirrors the routing.
  The order by name, then ID, is only the deterministic starting order.
  A selected genre without ancestors has no section. The graph is independent of the display tree
  and its zoom breadcrumb. `ancestry-layout.ts` ranks the graph and assigns lanes;
  `ancestry-routing.ts` turns measured card boxes into SVG paths (pure, so it is unit-tested without a layout engine).
  Other content-only pieces for the host's panel live in `GenreNodePanelContent.tsx`:
  `useGenreNodeRelations(nodes, nodeId, resolver)` (node, parent, children, root-first ancestors, each
  styled), `GenreNodeAncestors`, `GenreNodeFamily` (the mini tree: three fixed columns for the parents, the node and its
  children, joined by SVG curves. `FamilyDiagram` measures the markers after wrapping and centers the
  shorter columns on the middle markers, limiting the downward shift to 120px for large families;
  children sorted by `itemCount`,
  `GenreTreeNode.isOverview` children last; parent and node labels wrap under their dots, child labels beside theirs; the
  playground's `/?family` page renders its cases for visual checks; its optional `renderNodeIcon` draws a host-supplied icon in
  place of a chip's dot, at the dot's size with the node's fill as `color`, so a host can inject an
  icon this package cannot import) and `GenreNodeItemCount`, built on
  the ui package's `PanelSection` and `FieldList`, which own the section frame and field rows: `styles.css` only styles the tree and its chips, never a generic section. `NodeToolbar` is exported for the actions row.
- **Hover**: `GenreTreeProps.onNodeHover` fires when the pointer enters a node so a consumer can prefetch what it loads
  on click. D3 nodes (via
  `renderPopSubtree`) and ring chips fire it.
- **Gesture hit testing**: Labels and chips become draggable after 4 CSS pixels of movement;
  mouse background drags start on the first movement; touch background drags start after 4 CSS pixels. Toolbar and floating controls remain actionable.
  Recognized gestures suppress their pointer activation while preserving keyboard activation and
  the next independent tap. Content-start pinch resumes one-finger pan in `always` mode.
  A lone touch that stays within `TAP_MOVE_TOLERANCE_PX` is a tap, on background or on a node. Two such taps
  within `DOUBLE_CLICK_DELAY_MS` and `DOUBLE_TAP_MAX_DISTANCE_PX` zoom in by `DOUBLE_TAP_ZOOM_FACTOR`
  around the second release, whatever they landed on (touch browsers don't reliably fire `dblclick`); the
  pair activates no node: the first tap's pending click is cancelled when the second touch starts
  (`cancelPendingActivation`), and the second click is suppressed. Two taps on the same node are that
  node's own double-tap (`defer-click.ts`) and neither zoom nor pair. A first node tap still selects
  at once; a second tap on another node within the window also pairs, zooming and swallowing its click. Any other input cancels a pending tap.
  `usePanZoom` captures moving drag/pinch pointers on the viewport,
  transferring implicit touch capture away from nodes only when a gesture moves. Taps retain
  their normal targets. A single viewport-sized sibling shield blocks tree hover during gestures
  (including wheel input), below floating controls; it is hidden on commit and removed on unmount.
  The shield has its own compositor layer (`will-change: transform`): without it, showing the shield merges
  the overlays painted above it (controls, breadcrumb, host overlays) into a new viewport-sized layer that
  must raster on the first gesture frame, which left a missing tile on Android
  (BehindTheMusicTree/grow-the-music-tree-frontend#1120).
  Starting and ending input never changes `pointer-events` on the stage's descendants.
  The stage stays on its own compositor layer (`gtv-stage--composited`, `will-change: transform`)
  from the first commit where it is attached (even when it mounts after the hook, BehindTheMusicTree/genre-tree-view#448), so a gesture only moves an existing layer instead of rasterizing a fresh one before
  its first frame (BehindTheMusicTree/genre-tree-view#444). Gesture frames and the commit write the transform through one held Web
  Animation that is never cancelled while the hook is mounted: cancelling it, or dropping the
  promotion, makes Chrome replace the stage's layer (BehindTheMusicTree/genre-tree-view#466). Chrome does not re-raster a
  kept `will-change` layer when a zoom settles (only once the ideal scale exceeds the raster scale
  ~4x), so a zoom-in would stay blurry; a pure pan never re-rasters.
  Two pulses fix the raster scale by dropping the `will-change` hint for two frames, so cc re-picks it
  in that commit: a settled zoom-in more than 5% above the assumed raster scale (BehindTheMusicTree/genre-tree-view#488), and a deep
  zoom-out below 0.25 (and under half the assumed raster scale), where the visible area would raster
  at scale 1 and starve the tile manager on Android (BehindTheMusicTree/genre-tree-view#475). The held animation keeps the layer
  promoted; the pulses rely on Chromium cc constants (floor at native scale 1, ratio 0.25, re-raster
  ratio 4). The wheel backdrop shares that layer: a second stage-sized layer misses tiles during a
  pinch on a phone. Its first shape is an invisible rect containing all the others
  (`gtv-wheel-backdrop-bounds`), which keeps Chrome's per-frame `Layerize` at ~3 ms instead of ~19 ms
  on a Redmi Note 9 Pro (BehindTheMusicTree/grow-the-music-tree-frontend#870).
  The viewport behaves the same way (BehindTheMusicTree/genre-tree-view#451): the hook mirrors the attached viewport element into
  state, so the shield, wheel/touch listeners, resize observer and click suppression bind to a
  viewport that mounts after the hook and rebind if the element is swapped.
- **Wheel/touch capture**: `GenreTreeProps.wheelZoom` (`"always"` default | `"modifier"`) is passed
  to `usePanZoom`. In `"always"` mode any wheel over the viewport zooms at the cursor (drag pans).
  In `"modifier"` mode (for trees stacked in a scrolling page): a vertical-dominant
  wheel without Ctrl/Meta is left un-`preventDefault`ed so the page scrolls, while a
  horizontal-dominant one pans X (and is `preventDefault`ed, blocking macOS swipe-back);
  `usePanZoom` returns `touchAction: "pan-y"` (else `"none"`), which the renderer applies
  to its viewport; a lone touch pointer never pans the tree (mouse/pen drag still does)
  but stays tracked as a potential pinch half; and a non-passive `touchmove` listener
  `preventDefault`s whenever two or more fingers are down, so the browser can't claim a
  vertically-drifting pinch as page scroll (cooperative gestures, like Google Maps).
- **Floating controls layout**: the busy indicator, the `floatingControlsLeading` slot and the zoom
  card share one bottom-right row (`.gtv-wheel-floating-controls`) at every container width; the breadcrumb
  sits top-centre, so nothing reserves room beside the row. There is no orientation prop. `GenreTreeProps.showZoomControls` (`"auto"`
  default | `"always"` | `"never"`) shows the zoom buttons everywhere, nowhere, or, under `"auto"`,
  all of them off touch screens and only fit-to-frame on them (`@media (pointer: coarse)`, read in
  `FloatingControls.tsx`; `ZoomControls` `fitOnly`, since pinch replaces zoom in and zoom out); the
  `floatingControlsLeading` slot is unaffected.

A dot label competes for a place when its rank (log-scaled `itemCount` minus a penalty per level) passes
the zoom's threshold, or when it is one of the three best of its grid cell, non-muted genres first
(`locallyRankedIds`). The threshold alone is global, so it blanked whole deep branches of small genres
despite free space. Cells are 96 to 192 px on screen and nest across zooms, so a nominated label stays
nominated when zooming in; collisions still decide what shows. Below zoom 0.125 there is no quota: far-out
views stay uncluttered, and labels added outside the rim there would move the fitted wheel off centre. A fit at
0.125 or above (small trees, very large screens) frames the quota's labels like any other, so it can differ
slightly from a fit by the threshold alone.

The pop/core wheel paints dot and root labels in a sibling SVG in viewport coordinates.
The collision solver and fit envelopes share stage coordinates. At each settled zoom the
renderer projects label anchors around the wheel pivot and sets font sizes in screen
pixels. Between placements a single relative transform follows the live stage view.
This keeps large inverse-scaled fonts out of the composited stage on Android (BehindTheMusicTree/genre-tree-view#471).

The pop/core node and root groups (`g.node`, `g.gtv-root-label`) carry no `transform`: their
children are placed in stage coordinates, so a selection's dimming of unmuted nodes and links repaints
no per-node transform or filter (`browser/paint-properties.spec.ts`). Muted groups still use
`filter: grayscale(1)` (`styles.css`), which that guard does not cover.
The overlay holds text only for labels that are both visible and inside the viewport window: each
owner records its label spec (see `radial-label.ts`) and the collision pass decides which labels are
visible. Collision culling is the zoom-dependent decision that a label has room at all; viewport
windowing is the view-dependent decision that a visible label is on or near the screen. The window is
the viewport grown by 256 CSS px (`OVERSCAN_PX`) on each side, mapped into wheel coordinates. Labels
outside it hold no mirror group and no text element, so a pan only mounts or unmounts the labels crossing that edge. A hovered label keeps its group mounted.
Pure pans reuse the mounted window and do not rerun the collision pass. The window is replaced when
the viewport comes within 128 CSS px of its edge (`REFRESH_GUARD_PX`), when the projected window
exceeds twice the viewport grown by the overscan, and after a zoom or resize, which also reruns
collisions. While the viewport is unmeasured (width or height 0), every visible label stays mounted. Hovering a culled dot
mounts its label at the placement the pass gave it, even outside the window. The dot and its revealed
label share one hover target: moving from the dot onto the label keeps it mounted, and once the pointer
leaves both, it unmounts after 150 ms. This keeps the overlay small during pinch settle (BehindTheMusicTree/genre-tree-view#471, BehindTheMusicTree/genre-tree-view#537).

Radial Fit to frame measures natural node/label envelopes emitted by the layout, plus
links and the wheel circle. The pop/core wheel also includes labels placed at the
proposed fit scale, since their on-screen size does not shrink with the wheel. Each fit
starts from the same natural bounds so it is independent of prior pan or zoom. The wheel measures its wheel circle and one
content group (not each node), and refits only when that group, the wheel size or the frame changes. Within one
fit, the label owners are read once and each candidate scale only re-runs the zoom-dependent placement
(`createRadialLabelBoundsMeasurer`); that reader is dropped when the fit ends.

## Public surface

`index.ts` is the sole export boundary:

- Components: `GenreTreeWheelRadialPopCore`, `GenreTreeMergedRadial`, `GenreTreeWheelSkeleton`, `GenreTreeViewSkeleton` (no props; the loading placeholder for the Pop/Core view), `GenreNodeAncestors`, `GenreNodeFamily`,
  `GenreNodeItemCount`, `NodeToolbar` (content only; the shell is ui's `DetailPanel`; load `styles.css`).
- Helpers: `getGenreTreeColorByTmtId(tmtId?)` (fixed root colors keyed by `tmtId` only; FALLBACK_ROOT_COLOR otherwise), `getTextColorOnFill`, `tintSurface`, `ROOT_TINT_RATIO`, `TEXT_COLOR`, `ACCENT_TEXT_COLOR`, `DEFAULT_FRAME_WIDTH`, `DEFAULT_FRAME_HEIGHT`,
  `groupNodesByRoot`, `isZoomableNode`, `useGenreNodeRelations`.
- A genre under several parents is passed as one node per occurrence: each has its own `id` and `parentId`, and they share `genreId`. Selection, focus and callbacks identify the occurrence by `id`; `genreId` is informational and no renderer reads it. `GenreTreeMergedRadial` takes each genre once instead, with its parents as links.
- Types: `GenreTreeNode`, `GenreGraphNode`, `GenreGraphLink`, `GenreTreeMergedRadialProps`, `GenreTreeProps`, `GenreTreePlayState`,
  `GenreTreeAction`, `InfoPanelChild`, `GenreNodeRelations`, `GenreNodeStyle`, `GenreNodeStyleResolver`, `ObscuredInset`, `GenreNodeAncestorsProps`, `GenreNodeFamilyProps`, `GenreNodeIconRenderer`, `GenreNodeItemCountProps`, `NodeToolbarProps`,
  `GenreTreeWheelRadialPopCoreProps`, `GenreTreeViewMode` (`"pop-core"`, the only view mode), `FocusChangeReason`, `GenreTreeRootGroup`,
  `WheelZoomMode`, `ZoomControlsVisibility`.

Anything not re-exported here is a private implementation detail — treat new internals as private
unless a consumer need is established.

## Extraction context

This package was extracted from `grow-the-music-tree-frontend` so any BehindTheMusicTree app can
render the tree without depending on that app's contexts, data hooks, or domain types. Keep this
package free of app-specific data-fetching, routing, or domain assumptions — everything
consumer-specific goes through props/callbacks.
