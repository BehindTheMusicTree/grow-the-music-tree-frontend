"use client";

import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState, type ComponentProps, type ComponentType, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { z } from "zod";
import { Plus } from "lucide-react";
import { DetailPanelSearchLayout, type DetailPanelProps, IconTextButton, Button, RingLoader, useObscuredInset, useSheetViewport } from "@behindthemusictree/ui";
import { PanelExpandButton } from "./PanelExpandButton";
import { usePhoneLandscape } from "./usePhoneLandscape";
import InlineError from "../feedback/InlineError";

import {
  GenreTreeWheelSkeleton,
  GenreTreeViewSkeleton,
  useGenreNodeRelations,
} from "@behindthemusictree/genre-tree-view";
import type {
  GenreTreeAction,
  GenreTreeNode,
  GenreTreeViewport,
  GenreTreeProps,
  GenreNodeStyleResolver,
} from "@behindthemusictree/genre-tree-view";

import {
  CriteriaMinimum,
  toCriteriaMinimum,
  toGenreUuid,
  type GenreScope,
  type GenreSelectionNode,
  type GenreUuid,
  type ArtistSearchResult,
  type RenderSongLink,
  type SongSearchResult,
} from "@behindthemusictree/grow-core/genre-tree";
import { CriteriaOverview } from "@behindthemusictree/grow-core/genre-tree";
import { useGenreTreeViewState, useArtist, useUpdateGenre } from "@behindthemusictree/grow-core/genre-tree";
import { usePopup } from "@behindthemusictree/grow-core/popup";
import type { GenreDetailSlots } from "./GenreDetailExtras";
import type { GenreSelectionTracksSlots } from "./GenreSelectionTracks";
import type { HostOverlayPanel } from "./overlayPanel";
import { toTreeNodes } from "./playlist-tree/toTreeNodes";
import { toGenreNodeStyles } from "./playlist-tree/toGenreNodeStyles";
import type { RenderArtistLink, RenderPlaceLink } from "@behindthemusictree/grow-core/genre-tree";

import GenrePlaylistTreeWheelRadialPopCore, { type GenreFocusProps } from "./playlist-tree/TreeWheelRadialPopCore";
import { GenreTreeWheelHandoff } from "./GenreTreeWheelHandoff";
import { GenreTreeSearch, type GenreSearchGroupsProps } from "./GenreTreeSearch";
import { type SearchGroup } from "./search";
import { GenreOverviewDetailPanel } from "./GenreOverviewDetailPanel";
import { useGenreDetailContent } from "./GenreDetailPanel";
import ChangeParentPopup, { type ParentChange } from "./ChangeParentPopup";
import { useEntityPanel } from "./useEntityPanel";
import { SizeMetricToggle } from "./SizeMetricToggle";
import { WorldSubtreeToggle } from "./WorldSubtreeToggle";
import type { GenreTreeSizeMetric } from "./playlist-tree/size-metric";
import { useGenreSelectionPlayback } from "./playlist-tree/useGenreSelectionPlayback";
import type { GetGenreTreeShareUrl, GenreTreeShareTarget } from "./share";

export type { FocusChangeReason } from "@behindthemusictree/genre-tree-view";
export type { GenreFocusProps } from "./playlist-tree/TreeWheelRadialPopCore";

/** Artists are searched by default; picking one opens its panel (see `artistUuid`). */
export type ArtistSearchProps =
  | { artistSearch: false; onArtistSelect?: never; artistSearchBaseUrl?: never }
  | {
      artistSearch?: true;
      /** Notified when a suggestion is picked, after the view opens its artist panel. */
      onArtistSelect?: (artist: ArtistSearchResult) => void;
      /** Backend that serves `artists/` (search and the artist panel). Defaults to `getBackendBaseUrl`. */
      artistSearchBaseUrl?: () => string;
    };

// Grow sends side as a free string; the tree renderer only knows these two values.
const GenreSideSchema = z.enum(["core", "pop"]);

const NO_POP_ROOT_MESSAGE = "This genre tree has no 'Mainstream Pop' root yet.";

export type GenreTreeViewProps<O extends CriteriaOverview = CriteriaOverview> = {
  scope: GenreScope;
  /** "regions" lays the info panel out in the brand's left/center/right columns (see brand `--layout-center-*`). */
  placement?: "default" | "regions";
  handleGenreCreationAction: (parent: CriteriaMinimum | null) => void;
  handleGenreRenameAction: (genre: CriteriaMinimum) => void;
  getBackendBaseUrl: () => string;
  /** Called after the Parent popup moved a genre; `from` and `to` are genre (criteria) uuids, `from` null for a root genre, `to` null when the genre was made a root. */
  onParentChanged?: (change: ParentChange) => void;
  additionalActions?: (node: GenreTreeNode) => GenreTreeAction[];
  /**
   * Selected genre entity, including genres outside the rendered tree. A raw URL value is accepted as is:
   * one that names no genre opens a "not found" panel.
   */
  selectedGenreUuid?: string | null;
  /** Called on every user-driven selection change (tree click, search pick, search clear). */
  onSelectedGenreUuidChange?: (genreUuid: GenreUuid | null, method?: "push" | "replace") => void;
  /** Mount-only seed for the pan/zoom (pop-core view), replacing the initial fit. */
  defaultViewport?: GenreTreeViewport;
  /** Restore silently after layout; use a new revision for each navigation. Supply focus, selection,
   * and restoration together. User interaction supersedes a pending request. */
  viewportRestore?: GenreTreeProps["viewportRestore"];
  /** Fires after a user-driven pan/zoom settles. */
  onViewportChange?: (viewport: GenreTreeViewport) => void;
  /** When true, hides the "Add root" button and suppresses per-node
   * create/rename affordances, for a read-only consumer. Defaults to false. */
  readOnly?: boolean;
  /** Further result groups (e.g. places) shown in the search box next to genres, artists and songs. */
  extraSearchGroups?: SearchGroup[];
  /** Host search hooks run inside this subtree, so typing does not rerender the tree page. */
  SearchGroups?: ComponentType<GenreSearchGroupsProps>;
  /** Fires with the typed search text (empty when cleared), so a host can drive its own `extraSearchGroups`. */
  onSearchQueryChange?: (text: string) => void;
  /** Fires when the search box gains focus, e.g. to load data for `extraSearchGroups` lazily. */
  onSearchFocus?: () => void;
  /** Root element classes; the component adds no outer margin. */
  className?: string;
  /** Shows the "Tree display options" group (e.g. Rotation). Defaults to true. */
  showDisplayOptions?: boolean;
  /** Shows the "Add root" button (still hidden when `readOnly`). Defaults to true; a host rendering its own passes false. */
  showAddRoot?: boolean;
  /** Controlled wheel rotation. When provided, the internal Rotation toggle is not rendered — the consumer owns that UI. */
  allowWheelRotation?: boolean;
  /** Parses the selected genre's overview; pass an extended schema to keep consumer-specific fields. */
  criteriaOverviewSchema?: z.ZodType<O, unknown>;
  /** Consumer-specific rows rendered in the info panel after Summary. */
  renderGenreDetailExtras?: (overview: O) => ReactNode;
  /** Host control displayed before the size metric in the floating controls. */
  floatingControlsLeading?: ReactNode;
  /**
   * Adds a control that collapses the root with this Wikidata identifier (e.g. World, Q205049) to its
   * maximum radius without its descendants. The host gets each manual toggle; the wheel folds and unfolds it itself.
   */
  worldSubtree?: {
    rootWikidataId: string;
    onToggle?: () => void;
    /** Initial state at mount only; the host restores its remembered choice through this. */
    defaultExpanded?: boolean;
    /** Called on every change of the effective state, including openings by a World target. */
    onExpandedChange?: (expanded: boolean) => void;
  };
  /** Optional mobile action inside the search pill; e.g. the host's account menu. */
  searchTrailingAction?: ReactNode;
  /** Defaults to md. */
  searchFullWidthBreakpoint?: "sm" | "md";
  /** Controlled size metric of the pop-core nodes: song count or summed song views. Uncontrolled when omitted
   * (starts on songs). The toggle is hidden while an artist filters the tree, which only has song counts. */
  sizeMetric?: GenreTreeSizeMetric;
  onSizeMetricChange?: (metric: GenreTreeSizeMetric) => void;
  /** When set, artist names in the info panel's track list render through it (e.g. a router `Link`). In the artist
   * panel, names otherwise render as buttons that switch the panel to that artist. */
  renderArtistLink?: RenderArtistLink;
  /** Controlled artist panel (an artist uuid). It shares the info panel's slot: opening an artist clears the selected
   * genre; selecting a genre keeps the artist as a filter (the tree shows only genres the artist has songs in, and
   * the genre's songs and play button are limited to the artist) and shows the genre's panel instead. A host
   * `overlayPanel` takes precedence over the artist panel. */
  artistUuid?: string | null;
  /** Called when the user opens an artist (search pick, member link) or closes its panel. */
  onArtistUuidChange?: (uuid: string | null) => void;
  /** Controlled expanded state of the artist panel. Uncontrolled, it resets to compact on each artist. */
  artistExpanded?: boolean;
  onArtistExpandedChange?: (expanded: boolean) => void;
  /** Controlled song panel (a song uuid). Like the artist panel it shares the info panel's slot: opening a song clears
   * the selected genre and the artist; selecting a genre closes it. A host `overlayPanel` takes precedence. */
  songUuid?: string | null;
  /** Called when the user opens a song (search pick, title link) or closes its panel. */
  onSongUuidChange?: (uuid: string | null) => void;
  /** Controlled expanded state of the song panel. Uncontrolled, it resets to compact on each song. */
  songExpanded?: boolean;
  onSongExpandedChange?: (expanded: boolean) => void;
  /** Songs are searched by default; picking one opens its panel. */
  songSearch?: boolean;
  onSongSelect?: (song: SongSearchResult) => void;
  /** When set, song titles in the info panel's track list render through it (e.g. a router `Link` to the song).
   * By default they are buttons that open the song panel. */
  renderSongLink?: RenderSongLink;
  /** When set, the artist panel renders the artist's origin through it (e.g. a router `Link` to the map region). */
  renderPlaceLink?: RenderPlaceLink;
  /** Resolves a selected genre, artist or song to a share URL using the host app's routes. */
  getShareUrl?: GetGenreTreeShareUrl;
} & ArtistSearchProps &
  GenreDetailSlots<O> &
  GenreSelectionTracksSlots &
  GenreFocusProps & {
    /** Appended to a selected genre's panel, e.g. destructive actions. */
    renderDangerZone?: (node: GenreTreeNode) => ReactNode;
    /** Controlled expanded state of the genre panel. Uncontrolled when omitted. */
    expanded?: boolean;
    onExpandedChange?: (expanded: boolean) => void;
    /** A host panel rendered in the detail panel's slot; it takes precedence over the genre, song and artist panels.
     * Like theirs, its title fills the search field, whose clear button closes it. */
    overlayPanel?: HostOverlayPanel;
    /** Hides the info panel behind its edge tab; uncontrolled when omitted. Only applies with `placement="regions"`. */
    collapsed?: boolean;
    onCollapsedChange?: (collapsed: boolean) => void;
  };

const REGIONS_CLASS =
  "[--gtv-center-left:var(--layout-center-left)] [--gtv-center-right:var(--layout-center-right)] [--gtv-center-top:var(--layout-band-top)]";

const noop = () => {};

export function GenreTreeView<O extends CriteriaOverview = CriteriaOverview>({
  scope,
  handleGenreCreationAction,
  handleGenreRenameAction,
  onParentChanged,
  getBackendBaseUrl,
  additionalActions,
  selectedGenreUuid: controlledSelectedGenreUuid,
  onSelectedGenreUuidChange,
  defaultViewport,
  viewportRestore,
  onViewportChange,
  readOnly = false,
  className,
  showDisplayOptions = true,
  showAddRoot = true,
  allowWheelRotation: controlledAllowWheelRotation,
  criteriaOverviewSchema,
  renderGenreDetailExtras,
  floatingControlsLeading,
  worldSubtree,
  searchTrailingAction,
  searchFullWidthBreakpoint = "md",
  sizeMetric: controlledSizeMetric,
  onSizeMetricChange,
  renderArtistLink,
  artistUuid: controlledArtistUuid,
  onArtistUuidChange,
  artistExpanded: controlledArtistExpanded,
  onArtistExpandedChange,
  getShareUrl,
  extraSearchGroups = [],
  SearchGroups,
  onSearchQueryChange,
  onSearchFocus,
  artistSearch = true,
  onArtistSelect,
  artistSearchBaseUrl,
  songUuid: controlledSongUuid,
  onSongUuidChange,
  songExpanded: controlledSongExpanded,
  onSongExpandedChange,
  songSearch = true,
  onSongSelect,
  renderSongLink,
  renderPlaceLink,
  renderSummary,
  renderEssentialTracks,
  renderSongLeading,
  renderSongActions,
  renderTracksToolbar,
  renderDangerZone,
  expanded,
  onExpandedChange,
  collapsed,
  onCollapsedChange,
  overlayPanel,
  placement = "default",
  ...focus
}: GenreTreeViewProps<O>) {
  const getShareUrlRef = useRef(getShareUrl);
  getShareUrlRef.current = getShareUrl;
  const [internalArtistUuid, setInternalArtistUuid] = useState<string | null>(null);
  const isArtistControlled = controlledArtistUuid !== undefined;
  const artistUuid = isArtistControlled ? controlledArtistUuid : internalArtistUuid;
  const [internalSongUuid, setInternalSongUuid] = useState<string | null>(null);
  const isSongControlled = controlledSongUuid !== undefined;
  const songUuid = isSongControlled ? controlledSongUuid : internalSongUuid;
  const changeSong = (uuid: string | null) => {
    if (!isSongControlled) setInternalSongUuid(uuid);
    onSongUuidChange?.(uuid);
  };
  const [internalSizeMetric, setInternalSizeMetric] = useState<GenreTreeSizeMetric>("songs");
  const sizeMetric = controlledSizeMetric ?? internalSizeMetric;
  const deferredSizeMetric = useDeferredValue(sizeMetric);
  const changeSizeMetric = (metric: GenreTreeSizeMetric) => {
    if (controlledSizeMetric === undefined) setInternalSizeMetric(metric);
    onSizeMetricChange?.(metric);
  };
  const changeArtist = (uuid: string | null) => {
    if (!isArtistControlled) setInternalArtistUuid(uuid);
    onArtistUuidChange?.(uuid);
  };
  const {
    isLoading,
    isCountsPending,
    isError,
    refetch,
    nodes,
    worldRootId,
    hasWorldSubtree,
    worldSubtreeExpanded,
    setWorldSubtreeExpanded,
    toggleWorldSubtree,
    countsByGenreId,
    focusUuids,
    selectedGenreUuid,
    selectedNode,
    selectGenre,
    selectNode,
    clearSelection,
    canShowPopCore,
    allowWheelRotation: internalAllowWheelRotation,
    toggleWheelRotation,
    onNodeHover: handleNodeHover,
  } = useGenreTreeViewState<O>({
    scope,
    getBackendBaseUrl,
    selectedGenreUuid: controlledSelectedGenreUuid,
    onSelectedGenreUuidChange,
    criteriaOverviewSchema,
    artistUuid,
    worldSubtreeRootWikidataId: worldSubtree?.rootWikidataId,
    onWorldSubtreeToggle: worldSubtree?.onToggle,
    defaultWorldSubtreeExpanded: worldSubtree?.defaultExpanded,
    onWorldSubtreeExpandedChange: worldSubtree?.onExpandedChange,
  });

  const { mutate: updateGenre, isPending: isSideUpdating, isRefreshing: isSideRefreshing } = useUpdateGenre(scope, getBackendBaseUrl);
  // The selection can move to another genre before the tree shows the new side.
  const [sideToggledUuid, setSideToggledUuid] = useState<string | null>(null);
  // The artist detail can load after the filtered counts, so use the UUID as the filter state.
  const isArtistFiltered = artistUuid !== null;
  const canSizeByViews = !isArtistFiltered;

  const artistResult = useArtist(artistUuid, artistSearchBaseUrl ?? getBackendBaseUrl);
  const filterArtistName = artistResult.status === "success" ? artistResult.artist.name : null;
  const filterArtist = useMemo(
    () => (artistUuid !== null && filterArtistName !== null ? { uuid: artistUuid, name: filterArtistName } : null),
    [artistUuid, filterArtistName],
  );
  const playback = useGenreSelectionPlayback({ scope, artist: filterArtist });
  const openArtist = (uuid: string) => {
    if (selectedGenreUuid !== null) clearSelection();
    if (songUuid !== null) changeSong(null);
    changeArtist(uuid);
  };
  const openSong = (uuid: string) => {
    if (selectedGenreUuid !== null) clearSelection();
    changeSong(uuid);
  };
  // Kept stable: it feeds the memoized info panel body, which must not rebuild on every render.
  const openSongRef = useRef(openSong);
  openSongRef.current = openSong;
  const resolvedRenderSongLink = useCallback<RenderSongLink>(
    (song) =>
      renderSongLink ? (
        renderSongLink(song)
      ) : (
        <button type="button" onClick={() => openSongRef.current(song.uuid)} className="hover:underline">
          {song.title}
        </button>
      ),
    [renderSongLink],
  );
  const [expandedSongUuid, setExpandedSongUuid] = useState<string | null>(null);
  // Keyed by artist, so switching artists (including a host's back/forward) starts compact.
  const [expandedArtistUuid, setExpandedArtistUuid] = useState<string | null>(null);
  const artistBaseUrl = artistSearchBaseUrl ?? getBackendBaseUrl;
  const songBaseUrl = getBackendBaseUrl;
  const resolvedRenderArtistLink: RenderArtistLink =
    renderArtistLink ??
    ((artist) =>
      artist.isSpecialPurpose ? (
        artist.name
      ) : (
        <button type="button" onClick={() => openArtist(artist.uuid)} className="hover:underline">
          {artist.name}
        </button>
      ));
  const getGenrePath = (genre: CriteriaMinimum): GenreSelectionNode[] => {
    const path: GenreSelectionNode[] = [];
    let current = nodes.find((node) => node.uuid === genre.uuid);
    while (current) {
      path.unshift(current);
      const parentUuid: string | null = current.displayParentId;
      current = parentUuid ? nodes.find((node) => node.uuid === parentUuid) : undefined;
    }
    return path;
  };
  const entityPanel = useEntityPanel({
    scope,
    getBackendBaseUrl: songBaseUrl,
    getArtistBackendBaseUrl: artistBaseUrl,
    getShareUrl: getShareUrlRef.current,
    renderArtistLink: resolvedRenderArtistLink,
    renderSongLink: resolvedRenderSongLink,
    renderPlaceLink,
    song: {
      uuid: songUuid,
      expanded: controlledSongExpanded ?? (songUuid !== null && expandedSongUuid === songUuid),
      onExpandedChange: (on) => {
        if (controlledSongExpanded === undefined) setExpandedSongUuid(on ? songUuid : null);
        onSongExpandedChange?.(on);
      },
      onClose: () => changeSong(null),
    },
    artist: {
      uuid: artistUuid,
      expanded: controlledArtistExpanded ?? (artistUuid !== null && expandedArtistUuid === artistUuid),
      onExpandedChange: (on) => {
        if (controlledArtistExpanded === undefined) setExpandedArtistUuid(on ? artistUuid : null);
        onArtistExpandedChange?.(on);
      },
      onClose: () => changeArtist(null),
    },
    getGenrePath,
    onSelectGenreNode: (node) => {
      changeSong(null);
      selectGenre(toGenreUuid(node.uuid));
    },
  });
  // A host panel takes precedence over the genre's; a selected genre's panel replaces the artist's or song's, and the
  // artist stays active as a filter.
  const otherPanel = overlayPanel ?? (selectedGenreUuid !== null ? undefined : entityPanel);

  const [uncontrolledCollapsed, setUncontrolledCollapsed] = useState(false);
  const [uncontrolledExpanded, setUncontrolledExpanded] = useState(false);
  const isCollapsed = collapsed ?? uncontrolledCollapsed;
  const isExpanded = expanded ?? uncontrolledExpanded;
  const changeCollapsed = (next: boolean) => {
    setUncontrolledCollapsed(next);
    onCollapsedChange?.(next);
  };
  const changeExpanded = (next: boolean) => {
    setUncontrolledExpanded(next);
    onExpandedChange?.(next);
  };
  useEffect(() => {
    setUncontrolledCollapsed(false);
  }, [selectedGenreUuid, artistUuid, songUuid]);

  const [isWheelRevealed, setIsWheelRevealed] = useState(false);
  // The panel stands beside a tree that fades in, so it waits for the tree. No tree renders without a "Mainstream Pop" root.
  const isTreeReady = !isLoading && !isError && (!canShowPopCore || isWheelRevealed);

  // The tree publishes how it draws each node; the panel header and family chips reuse it.
  const [resolveStyle, setResolveStyle] = useState<GenreNodeStyleResolver | null>(null);
  const handleNodeStyleResolverChange = useCallback(
    (resolver: GenreNodeStyleResolver) => setResolveStyle(() => resolver),
    [],
  );
  const panelRef = useRef<HTMLDivElement>(null);
  const obscuredInset = useObscuredInset(panelRef);
  const hostPanel = { obscuredInset, onNodeStyleResolverChange: handleNodeStyleResolverChange };

  const nodeMetric: GenreTreeSizeMetric = isArtistFiltered || !canSizeByViews ? "songs" : deferredSizeMetric;
  const treeNodes = useMemo(
    () => toTreeNodes(nodes, countsByGenreId, nodeMetric, focusUuids),
    [nodes, countsByGenreId, nodeMetric, focusUuids],
  );
  const relations = useGenreNodeRelations(
    treeNodes,
    !overlayPanel && selectedNode ? selectedNode.uuid : null,
    resolveStyle,
  );

  const treeStyles = useMemo(() => toGenreNodeStyles(relations), [relations]);

  const validSelectedGenreUuid = toGenreUuid(selectedGenreUuid);
  const [selectionHistory, setSelectionHistory] = useState<{ current: GenreUuid | null; previous: GenreUuid | null }>({ current: validSelectedGenreUuid, previous: null });
  if (selectionHistory.current !== validSelectedGenreUuid) {
    setSelectionHistory({ current: validSelectedGenreUuid, previous: selectionHistory.current ?? selectionHistory.previous });
  }
  const handlePrevious = selectionHistory.previous ? () => selectGenre(selectionHistory.previous) : undefined;

  const { showPopup, hidePopup } = usePopup();
  const reopenPanel = () => { setUncontrolledCollapsed(false); onCollapsedChange?.(false); };
  const handleSelectedNodeChange = (node: { id: string } | null, details?: { reason: "collapse" }) => {
    // Folding the World root clears a selection inside it in place: the panel keeps its state.
    if (details?.reason === "collapse") {
      selectGenre(null, "replace");
      return;
    }
    reopenPanel();
    if (node !== null && songUuid !== null) changeSong(null);
    selectNode(node);
  };
  const handleGenreSearchSelect = (node: GenreSelectionNode) => {
    reopenPanel();
    if (songUuid !== null) changeSong(null);
    selectGenre(toGenreUuid(node.uuid));
  };

  // Mirrors genre-tree-view's isZoomableNode over the nodes.
  const selectedUuid = selectedNode?.uuid;
  const selectedChildren = selectedUuid
    ? nodes.filter((node) => node.displayParentId === selectedUuid)
    : [];
  const canZoomIn =
    focus.onFocusGenreChange !== undefined &&
    selectedUuid !== undefined &&
    focus.focusGenreUuid !== selectedUuid &&
    selectedChildren.length > 0 &&
    selectedChildren.filter((child) => child.side === "pop").length <= 1;
  const handleGenreSearchZoomIn = () => {
    if (selectedUuid) focus.onFocusGenreChange?.(selectedUuid, "zoom-in");
  };
  const zoomInRef = useRef<(() => void) | undefined>(undefined);
  zoomInRef.current = canZoomIn ? handleGenreSearchZoomIn : undefined;

  const criteria = selectedNode ? toCriteriaMinimum(selectedNode) : undefined;
  const parentNode = nodes.find(({ uuid }) => uuid === selectedNode?.displayParentId);
  const canToggleSide = !readOnly && selectedNode !== undefined && parentNode !== undefined && parentNode.displayParentId === null;
  const side = selectedNode?.side ? GenreSideSchema.parse(selectedNode.side) : "core";
  const popSibling = canToggleSide && side === "core" ? nodes.find((sibling) => sibling.displayParentId === parentNode.uuid && sibling.uuid !== selectedNode?.uuid && sibling.side === "pop") : undefined;
  const shareTarget: GenreTreeShareTarget | undefined = validSelectedGenreUuid ? { kind: "genre", genreUuid: validSelectedGenreUuid, name: criteria?.name ?? "Genre", scope, artistUuid } : undefined;
  const shareUrl = shareTarget ? getShareUrlRef.current?.(shareTarget) ?? undefined : undefined;
  const genreContent = useGenreDetailContent<O>({
    genreUuid: selectedGenreUuid,
    scope, getBackendBaseUrl,
    onSelectGenre: (uuid) => { reopenPanel(); selectGenre(uuid); },
    expanded: isExpanded,
    treeStyles,
    playback,
    band: {
      ...(relations ? { node: relations.node } : {}),
      shareTarget: shareUrl ? shareTarget : undefined, shareUrl,
      onZoomIn: zoomInRef.current,
      onAddChild: readOnly || !criteria ? undefined : () => handleGenreCreationAction(criteria),
      onRename: readOnly || !criteria ? undefined : () => handleGenreRenameAction(criteria),
      onChangeParent: readOnly || !selectedNode
        ? undefined
        : () =>
            showPopup(
              <ChangeParentPopup
                node={selectedNode}
                nodes={nodes}
                scope={scope}
                getBackendBaseUrl={getBackendBaseUrl}
                onClose={hidePopup}
                onParentChanged={onParentChanged}
              />,
            ),
      side,
      onToggleSide: canToggleSide && criteria
        ? () => {
            setSideToggledUuid(criteria.uuid);
            updateGenre({ uuid: criteria.uuid, data: { side: side === "pop" ? "core" : "pop" } });
          }
        : undefined,
      toggleSidePending: (isSideUpdating || isSideRefreshing) && criteria?.uuid === sideToggledUuid,
      toggleSideDisabledReason: popSibling
        ? `${popSibling.name} is already the pop side of ${parentNode?.name}`
        : undefined,
      additionalActions,
    },
    extras: { criteriaOverviewSchema, renderGenreDetailExtras, renderArtistLink,
      renderSongLink: resolvedRenderSongLink, artist: filterArtist, renderSummary,
      renderEssentialTracks, renderSongLeading, renderSongActions, renderTracksToolbar },
    trailing: relations ? renderDangerZone?.(relations.node) : undefined,
  });

  const isRotationControlled = controlledAllowWheelRotation !== undefined;
  const allowWheelRotation = controlledAllowWheelRotation ?? internalAllowWheelRotation;

  type ActivePanel = {
    title: ReactNode;
    content: ReactNode;
    cover?: ReactNode;
    aside?: ReactNode;
    expanded: boolean;
    onExpandedChange?: (expanded: boolean) => void;
    onClose: () => void;
    // Every panel's name lives in the search field, and the search field closes it; null leaves the field empty.
    searchName: string | null;
    headerAccent?: { background: string; color: string };
    headerActions?: ReactNode;
    headerActionGroup?: DetailPanelProps["headerActionGroup"];
  };
  let activePanel: ActivePanel | null = null;
  if (otherPanel) {
    activePanel = {
      title: otherPanel.title,
      content: otherPanel.content,
      cover: otherPanel.cover,
      aside: otherPanel.extraContent,
      expanded: otherPanel.expanded ?? false,
      onExpandedChange: otherPanel.onExpandedChange,
      onClose: otherPanel.onClose,
      searchName: otherPanel.title,
    };
  } else if (selectedGenreUuid !== null) {
    activePanel = {
      title: genreContent.title,
      content: genreContent.content,
      aside: genreContent.aside,
      expanded: isExpanded,
      onExpandedChange: changeExpanded,
      onClose: clearSelection,
      searchName: genreContent.name,
      headerAccent: genreContent.headerAccent,
      headerActions: genreContent.headerActions,
      headerActionGroup: genreContent.headerActionGroup,
    };
  }
  const isPanelShown = activePanel !== null && (selectedGenreUuid !== null || isTreeReady);

  const detailTab =
    placement === "regions" && activePanel?.onExpandedChange
      ? {
          edge: activePanel.expanded
            ? { label: "Shrink panel", onClick: () => activePanel.onExpandedChange?.(false) }
            : isCollapsed
              ? null
              : { label: "Hide panel", onClick: () => changeCollapsed(true) },
          center: activePanel.expanded
            ? null
            : isCollapsed
              ? { label: "Show panel", onClick: () => changeCollapsed(false) }
              : activePanel.onExpandedChange
                ? { label: "Extend panel", onClick: () => activePanel.onExpandedChange?.(true) }
                : null,
        }
      : undefined;

  const expandButton =
    placement === "default" && activePanel?.onExpandedChange ? (
      <PanelExpandButton
        expanded={activePanel.expanded}
        onToggle={() => activePanel.onExpandedChange?.(!activePanel.expanded)}
        grouped={activePanel.headerActionGroup !== undefined}
        inheritColor={activePanel.headerAccent !== undefined}
      />
    ) : null;

  const renderArtistFilter = () => {
    if (isLoading || !filterArtist) return null;
    return (
      <span className="inline-flex items-center overflow-hidden rounded-full bg-[var(--color-neutral-100)] text-body">
        <button
          type="button"
          className="py-1 pl-3 pr-2 [@media(pointer:coarse)]:min-h-[var(--layout-touch-target)] hover:underline"
          aria-label={`Show artist ${filterArtist.name}`}
          onClick={() => {
            if (selectedGenreUuid !== null) clearSelection();
          }}
        >
          {filterArtist.name}
        </button>
        {isCountsPending && (
          <span role="status" className="inline-flex items-center pr-2">
            <RingLoader size={14} />
            <span className="sr-only">Loading genres for {filterArtist.name}</span>
          </span>
        )}
        <button
          type="button"
          className="py-1 pl-1 pr-3 [@media(pointer:coarse)]:min-h-[var(--layout-touch-target)] hover:text-[var(--color-text)]"
          aria-label={`Clear artist filter ${filterArtist.name}`}
          onClick={() => changeArtist(null)}
        >
          ×
        </button>
      </span>
    );
  };

  // Below md, or in phone landscape, DetailPanel's header carries the title and Close, so the search field stays empty.
  const phoneLandscape = usePhoneLandscape();
  const sheetViewport = useSheetViewport();
  const titleInSearch = !sheetViewport && !phoneLandscape;
  // Sheet viewports host the zoom breadcrumb under the search row, so it moves with the search and stays under the sheet.
  // Landscape phones keep the breadcrumb in the tree: their search row does not stack above the sheet.
  const showBreadcrumbSlot = placement === "regions" && sheetViewport && !phoneLandscape && Boolean(focus.focusGenreUuid && focus.onFocusGenreChange);
  const [breadcrumbSlot, setBreadcrumbSlot] = useState<HTMLDivElement | null>(null);
  const actions = (
    <>
      {!isLoading && !isError && (
        <GenreTreeSearch
          artistBaseUrl={artistBaseUrl}
          songBaseUrl={songBaseUrl}
          artistSearch={Boolean(artistSearch)}
          songSearch={Boolean(songSearch)}
          onArtistSelect={(artist) => { openArtist(artist.uuid); onArtistSelect?.(artist); }}
          onSongSelect={(song) => { openSong(song.uuid); onSongSelect?.(song); }}
          SearchGroups={SearchGroups}
          nodes={nodes}
          onSelect={handleGenreSearchSelect}
          onSelectGenre={(uuid) => { reopenPanel(); if (songUuid) changeSong(null); selectGenre(uuid); }}
          selectedName={titleInSearch ? activePanel?.searchName ?? null : null}
          onClear={titleInSearch ? activePanel?.onClose : undefined}
          showClear={titleInSearch ? activePanel !== null : undefined}
          clearLabel={titleInSearch ? "Close panel" : undefined}
          onPrevious={handlePrevious}
          onQueryChange={onSearchQueryChange}
          onFocus={onSearchFocus}
          trailingAction={searchTrailingAction}
          trailingActionBreakpoint="md"
          fullWidthBreakpoint={searchFullWidthBreakpoint}
          extraGroups={extraSearchGroups}
        />
      )}
      {!isLoading && !isError && filterArtist && (
        <div className="hidden w-full justify-center max-md:flex">{renderArtistFilter()}</div>
      )}
      <div className="contents max-md:flex max-md:w-full max-md:items-center max-md:gap-2 max-md:overflow-x-auto max-md:[scrollbar-width:none] max-md:[&>*]:shrink-0">
        {!isLoading && !isError && showDisplayOptions && (
          <div
            className="flex items-center gap-1"
            role="group"
            aria-label="Tree display options"
          >
            {!isRotationControlled && (
              <Button
                variant={allowWheelRotation ? "default" : "outline"}
                size="sm"
                onClick={toggleWheelRotation}
              >
                Rotation
              </Button>
            )}
          </div>
        )}
        {!isLoading && !isError && !readOnly && showAddRoot && (
          <IconTextButton
            icon={Plus}
            text="Add root"
            onClick={() => handleGenreCreationAction(null)}
          />
        )}
      </div>
    </>
  );

  return (
    <DetailPanelSearchLayout
      data-left-panel={isPanelShown && !isCollapsed ? undefined : "hidden"}
      className={[
        "genre-tree-view relative flex flex-col h-full",
        placement === "regions" && REGIONS_CLASS,
        // The actions row comes earlier in the DOM at z-30; the sheet needs z-30 too so it paints over the row while it moves.
        !phoneLandscape && "max-md:[&_[data-detail-panel][data-sheet-position]]:z-30",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
    >
      <div
        data-panel-search={phoneLandscape ? "" : undefined}
        className={`actions-container absolute z-30 flex items-center gap-2 ${
          placement === "regions"
            ? [
                "left-[calc(var(--layout-gutter)+var(--layout-panel-inset))] top-[calc(var(--layout-gutter)+var(--layout-panel-inset))] md:left-[var(--layout-panel-inset)] md:top-[var(--layout-panel-inset)] max-md:flex-col max-md:items-stretch",
                searchFullWidthBreakpoint === "sm" ? "max-sm:right-[calc(var(--layout-gutter)+var(--layout-panel-inset))]" : "max-md:right-[calc(var(--layout-gutter)+var(--layout-panel-inset))]",
                searchTrailingAction ? "max-md:top-[max(var(--layout-panel-inset),env(safe-area-inset-top))]" : "max-md:top-[var(--layout-band-top)]",
              ].join(" ")
            : "left-5 top-5"
        }`}
      >
        {actions}
        {showBreadcrumbSlot && <div ref={setBreadcrumbSlot} className="flex w-full justify-center" />}
      </div>
      {!isLoading && !isError && filterArtist && (
        <div
          className={`absolute left-1/2 z-30 hidden -translate-x-1/2 md:block ${
            placement === "regions" ? "top-[calc(var(--layout-gutter)+var(--layout-panel-inset))] md:top-[var(--layout-panel-inset)]" : "top-5"
          }`}
        >
          {renderArtistFilter()}
        </div>
      )}
      <div className="content-container flex-1 min-h-0 flex flex-row gap-4">
        <div className="tree-view-container relative flex-1 min-w-0 flex flex-col h-full">
          {isLoading ? (
            <GenreTreeViewSkeleton />
          ) : isError ? (
            <InlineError message="Couldn't load the genre tree." onRetry={refetch} className="m-auto" />
          ) : !canShowPopCore ? (
            <p role="alert" className="m-auto text-center">
              {NO_POP_ROOT_MESSAGE}
            </p>
          ) : (
            // The info panel's top edge aligns with the tree's; the search bar floats `--layout-panel-inset` below it,
            // and the header inset extends the header's fill behind the bar, Google Maps style.
            // The panel's own Zoom in button is hidden: the search bar carries it.
            <div className="tree-container search-overlay relative flex-1 w-full min-h-0 ">
              <GenreTreeWheelHandoff skeleton={<GenreTreeWheelSkeleton />} onRevealedChange={setIsWheelRevealed}>
                <GenrePlaylistTreeWheelRadialPopCore
                  scope={scope}
                  nodes={nodes}
                  collapsibleRootId={worldRootId ?? undefined}
                  collapsibleRootCollapsed={!worldSubtreeExpanded}
                  onCollapsibleRootCollapsedChange={(collapsed) => setWorldSubtreeExpanded(!collapsed)}
                  bottomRootId={worldRootId ?? undefined}
                  countsByGenreId={countsByGenreId}
                  focusUuids={focusUuids}
                  handleGenreCreationAction={handleGenreCreationAction}
                  handleGenreRenameAction={handleGenreRenameAction}
                  additionalActions={additionalActions}
                  onSelectedNodeChange={handleSelectedNodeChange}
                                                      onNodeHover={handleNodeHover}
                  {...hostPanel}
                  playback={playback}
                  selectedNodeId={selectedNode?.uuid ?? null}
                  readOnly={readOnly}
                  allowWheelRotation={allowWheelRotation}
                  sizeMetric={isArtistFiltered || !canSizeByViews ? "songs" : deferredSizeMetric}
                  renderBreadcrumb={breadcrumbSlot ? (breadcrumb) => createPortal(breadcrumb, breadcrumbSlot) : undefined}
                  floatingControlsLeading={
                    floatingControlsLeading || canSizeByViews || hasWorldSubtree ? (
                      <div className="flex items-center gap-2">
                        {floatingControlsLeading}
                        {hasWorldSubtree && (
                          <WorldSubtreeToggle expanded={worldSubtreeExpanded} onToggle={toggleWorldSubtree} />
                        )}
                        {canSizeByViews && <SizeMetricToggle value={sizeMetric} pending={deferredSizeMetric !== sizeMetric || isCountsPending} onChange={changeSizeMetric} />}
                      </div>
                    ) : undefined
                  }
                  defaultViewport={defaultViewport}
                  viewportRestore={viewportRestore}
                  onViewportChange={onViewportChange}
                  {...focus}
                />
              </GenreTreeWheelHandoff>
            </div>
          )}
          {/* Always mounted: useObscuredInset observes the node once, so it must exist when the host mounts. */}
          <GenreOverviewDetailPanel
            genreUuid={!otherPanel && genreContent.name && selectedGenreUuid ? toGenreUuid(selectedGenreUuid) : null}
            scope={scope}
            getBackendBaseUrl={getBackendBaseUrl}
            criteriaOverviewSchema={criteriaOverviewSchema}
            ref={panelRef}
            side="left"
            title={activePanel?.title ?? ""}
            cover={activePanel?.cover}
            titleInSearch={!isLoading && !isError}
            headerAccent={activePanel?.headerAccent} headerActionGroup={activePanel?.headerActionGroup}
            headerActions={activePanel?.headerActions ? <>{activePanel.headerActions}{expandButton}</> : expandButton}
            onClose={activePanel?.onClose ?? noop}
            collapsed={isCollapsed || !isPanelShown}
            expanded={activePanel?.expanded}
            onExpandedChange={activePanel?.onExpandedChange}
            aside={activePanel?.aside}
            edgeTab={detailTab}
          >
            {activePanel?.aside && !activePanel.expanded ? (
              <>
                {activePanel.content}
                {activePanel.aside}
              </>
            ) : (
              activePanel?.content
            )}
          </GenreOverviewDetailPanel>
        </div>
      </div>
    </DetailPanelSearchLayout>
  );
}
