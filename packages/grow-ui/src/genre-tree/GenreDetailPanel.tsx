"use client";

import { useMemo, type ReactNode, type ComponentProps } from "react";
import {
  GenreNodeAncestryGraph,
  GenreNodeFamily,
  getGenreTreeColorByTmtId,
  getTextColorOnFill,
  TEXT_COLOR,
  tintSurface,
  type GenreNodeIconRenderer,
  type GenreNodeStyle,
  type GenreTreeNode,
  type InfoPanelChild,
} from "@behindthemusictree/genre-tree-view";
import { DetailPanel, GROUPED_HEADER_BUTTON_CLASS, IconButton, Skeleton, useSheetViewport } from "@behindthemusictree/ui";
import { Maximize2, Minimize2 } from "lucide-react";

import {
  useFetchGenreDetail,
  defaultGenreMusicSelection,
  genreMusicCount,
  GenrePlaylistSummarySchema,
  GenreCatalogueCountsSchema,
  useGenrePlayCountsState,
  type CriteriaOverview,
  type GenreScope,
  type GenreUuid,
  GenreUuidSchema,
} from "@behindthemusictree/grow-core/genre-tree";

import { GenreOverviewDetailPanel } from "./GenreOverviewDetailPanel";
import { GenreInfoPanelBody, type GenreInfoPanelBodyProps } from "./GenreInfoPanelBody";
import GenrePlayActions from "./GenrePlayActions";
import ShareActionButton from "./ShareActionButton";
import { RegionGlobeIcon } from "./RegionGlobeIcon";
import type { GenreTreeShareTarget } from "./share";
import { useGenreSelectionPlayback, type GenreSelectionPlayback } from "./playlist-tree/useGenreSelectionPlayback";

export type GenreDetailPanelProps<O extends CriteriaOverview> = {
  /** May be a raw URL value: one that names no genre renders "Genre not found". */
  genreUuid: string;
  scope: GenreScope;
  getBackendBaseUrl: () => string;
  onClose: () => void;
  /** Fired with the uuid of a family or ancestor chip the user picked. */
  onSelectGenre: (genreUuid: GenreUuid) => void;
  /** When set, the panel offers "Focus". */
  onZoomIn?: () => void;
  /** Absolute or relative URL that shares this genre; the share action shows only when set. */
  shareUrl?: string;
  shareTarget?: GenreTreeShareTarget;
  collapsed?: boolean;
  expanded?: boolean;
  onExpandedChange?: (expanded: boolean) => void;
  /** Tab on the panel's inner edge, for hosts that hide and show the panel. */
  edgeTab?: ComponentProps<typeof DetailPanel>["edgeTab"];
  extras?: GenreInfoPanelBodyProps<O>["extras"];
  /** The host's search field shows this genre's name and closes the panel. */
  titleInSearch?: boolean;
};

// Relatives from the detail endpoint carry no song count, so the family dots share one size.
const RELATIVE_ITEM_COUNT = 1;

/** A relative of the genre as the reference detail serves it. */
type GenreRelative = { uuid: string; name: string; side?: "core" | "pop" | null; wikidataId?: string | null; isOverview: boolean };

function toNode(genre: GenreRelative, parentId: string | null): GenreTreeNode {
  return {
    id: genre.uuid,
    parentId,
    name: genre.name,
    itemCount: RELATIVE_ITEM_COUNT,
    side: genre.side ?? undefined,
    wikidataId: genre.wikidataId,
    isOverview: genre.isOverview,
  };
}

const renderOverviewIcon: GenreNodeIconRenderer = (node) => (node.isOverview ? <RegionGlobeIcon /> : null);

type GenreDetailContentOptions<O extends CriteriaOverview> = {
  genreUuid: string | null;
  scope: GenreScope;
  getBackendBaseUrl: () => string;
  onSelectGenre: (uuid: GenreUuid) => void;
  extras?: GenreInfoPanelBodyProps<O>["extras"];
  band?: Partial<GenreInfoPanelBodyProps<O>["band"]>;
  playback?: GenreSelectionPlayback;
  trailing?: ReactNode;
  expanded?: boolean;
  /** How the mounted tree draws this genre and its relatives, by genre uuid; genres it omits fall back to the root color. */
  treeStyles?: ReadonlyMap<GenreUuid, GenreNodeStyle>;
};

/** Shared entity data and content; the host owns the panel shell and placement. */
export function useGenreDetailContent<O extends CriteriaOverview>({
  genreUuid, scope, getBackendBaseUrl, onSelectGenre, extras, band, playback: hostPlayback, trailing, expanded, treeStyles,
}: GenreDetailContentOptions<O>) {
  const sheetViewport = useSheetViewport();
  const result = useFetchGenreDetail(genreUuid, scope, getBackendBaseUrl);
  const detail = result.status === "success" ? result.genre : undefined;
  const defaultPlayback = useGenreSelectionPlayback({ scope, artist: extras?.artist });
  const playback = hostPlayback ?? defaultPlayback;
  const catalogueCounts = detail?.catalogue ? GenreCatalogueCountsSchema.parse(detail.catalogue) : null;
  // Play actions and the playable state read playable songs, not the catalogue (which includes unplayable ones).
  const playCounts = useGenrePlayCountsState({ scope, getBackendBaseUrl }, detail ? GenreUuidSchema.parse(detail.uuid) : null, catalogueCounts, extras?.artist?.uuid ?? null);

  const view = useMemo(() => {
    if (!detail) return null;
    const rootColor = getGenreTreeColorByTmtId(detail.root.tmtId);
    const relativeStyle = (genre: Pick<GenreRelative, "uuid">) =>
      treeStyles?.get(genre.uuid as GenreUuid) ?? { fill: tintSurface(rootColor), textColor: TEXT_COLOR };
    const relative = (genre: GenreRelative, parentId: string | null): InfoPanelChild => ({
      node: toNode(genre, parentId),
      ...relativeStyle(genre),
    });
    const own = treeStyles?.get(detail.uuid as GenreUuid) ?? { fill: rootColor, textColor: getTextColorOnFill(rootColor) };
    const referenceAncestry = detail.ancestorEdges.length > 0 ? {
      nodes: [
        { id: detail.uuid, name: detail.name, ...own },
        ...detail.ascendants.map(({ ascendant }) => ({ id: ascendant.uuid, name: ascendant.name, ...relativeStyle(ascendant) })),
      ],
      edges: detail.ancestorEdges.map(({ parentUuid, childUuid }) => ({ parentId: parentUuid, childId: childUuid })),
    } : null;
    return {
      node: {
        id: detail.uuid,
        parentId: detail.parent?.uuid ?? null,
        name: detail.name,
        itemCount: genreMusicCount(detail.criteriaPlaylist ? GenrePlaylistSummarySchema.parse(detail.criteriaPlaylist) : GenreCatalogueCountsSchema.parse(detail.catalogue)),
        wikidataId: detail.wikidataId,
        tmtId: detail.tmtId,
        isOverview: detail.isOverview,
      } satisfies GenreTreeNode,
      fill: own.fill,
      textColor: own.textColor,
      parentNode: detail.parent ? relative(detail.parent, null) : null,
      childNodes: detail.children.map((child) => relative(child, detail.uuid)),
      referenceAncestry,
    };
  }, [detail, treeStyles]);

  if (result.status === "not-found") return {
    name: null,
    title: "Genre not found",
    content: <p className="text-[var(--color-text-muted)]">This genre does not exist.</p>,
  };
  if (result.status === "error") return {
    name: null,
    title: "Genre unavailable",
    content: <p role="alert" className="text-body text-[var(--color-text)]">This genre could not be loaded.</p>,
  };
  if (!detail || !view) return {
    name: null,
    title: "Loading genre…",
    content: <div className="flex flex-col gap-3" aria-busy="true" data-testid="genre-detail-panel-skeleton">
      <Skeleton className="h-6 w-2/3" />
      <Skeleton className="h-4 w-full" />
      <Skeleton className="h-4 w-3/4" />
    </div>,
  };

  const selectGenre = (nodeId: string) => onSelectGenre(GenreUuidSchema.parse(nodeId));
  const family = (
    <GenreNodeFamily
      node={view.node}
      fill={view.fill}
      textColor={view.textColor}
      parentNode={view.parentNode}
      childNodes={view.childNodes}
      onSelectNode={selectGenre}
      renderNodeIcon={renderOverviewIcon}
    />
  );
  const ancestors = view.referenceAncestry && (
    <GenreNodeAncestryGraph currentId={view.node.id} {...view.referenceAncestry} onSelectNode={selectGenre} />
  );

  const shareTarget = band?.shareTarget?.kind === "genre" ? { ...band.shareTarget, name: detail.name } : band?.shareTarget;
  // Below md the title row carries Share and the genre-only play; the band keeps the rest.
  const headerActions = sheetViewport ? (
    <div className="flex shrink-0 items-center gap-0 empty:hidden">
      {playCounts.counts && <GenrePlayActions genre={{ uuid: detail.uuid as GenreUuid, name: detail.name }} detail={playCounts.counts} isOverview={detail.isOverview} playback={playback} placement="header" />}
      {shareTarget && band?.shareUrl && <ShareActionButton target={shareTarget} url={band.shareUrl} placement="header" />}
    </div>
  ) : undefined;

  return {
    name: detail.name,
    title: detail.name,
    headerAccent: { background: view.fill, color: view.textColor },
    headerActions,
    headerActionGroup: sheetViewport ? { surface: `color-mix(in srgb, ${view.fill} 88%, white)`, foreground: view.textColor, gap: "5px" } : undefined,
    aside: expanded ? ancestors : undefined,
    content: <>
      <GenreInfoPanelBody<O>
        family={<>{family}{!expanded && ancestors}</>}
        genreUuid={detail.uuid as GenreUuid}
        playDetail={playCounts.counts}
        isOverview={detail.isOverview}
        playPlacement={sheetViewport ? "remaining" : "all"}
        playUnavailable={playCounts.failed ? { onRetry: playCounts.retry } : null}
        selection={catalogueCounts ? defaultGenreMusicSelection(catalogueCounts) : undefined}
        wikidataId={detail.wikidataId}
        scope={scope}
        getBackendBaseUrl={getBackendBaseUrl}
        playback={playback}
        band={{ node: view.node, ...band, shareTarget: sheetViewport ? undefined : shareTarget, shareUrl: sheetViewport ? undefined : band?.shareUrl }}
        extras={{ ...extras, imageInCover: true }}
      />
      {trailing}
    </>,
  };
}

export function GenreDetailPanel<O extends CriteriaOverview>({
  genreUuid, scope, getBackendBaseUrl, onClose, onSelectGenre, onZoomIn,
  shareUrl, shareTarget, collapsed, expanded, onExpandedChange, edgeTab, extras, titleInSearch,
}: GenreDetailPanelProps<O>) {
  const panel = useGenreDetailContent({
    genreUuid, scope, getBackendBaseUrl, onSelectGenre, extras, expanded,
    band: { onZoomIn, shareUrl, shareTarget: shareUrl ? shareTarget : undefined },
  });
  return (
    <GenreOverviewDetailPanel genreUuid={panel.name ? GenreUuidSchema.parse(genreUuid) : null} scope={scope} getBackendBaseUrl={getBackendBaseUrl} criteriaOverviewSchema={extras?.criteriaOverviewSchema} side="left" title={panel.title} headerAccent={panel.headerAccent} headerActionGroup={panel.headerActionGroup}
      onClose={onClose} collapsed={collapsed} expanded={expanded}
      onExpandedChange={onExpandedChange} edgeTab={edgeTab} aside={panel.aside} titleInSearch={titleInSearch}
      headerActions={<>{panel.headerActions}{onExpandedChange ? <IconButton aria-label={expanded ? "Shrink panel" : "Extend panel"} className={panel.headerActionGroup ? GROUPED_HEADER_BUTTON_CLASS : undefined} onClick={() => onExpandedChange(!expanded)}>
        {expanded ? <Minimize2 aria-hidden="true" className="h-4 w-4" /> : <Maximize2 aria-hidden="true" className="h-4 w-4" />}
      </IconButton> : undefined}</>}
    >
      {panel.content}
    </GenreOverviewDetailPanel>
  );
}
