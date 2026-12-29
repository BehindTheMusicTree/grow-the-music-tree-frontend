"use client";

import { SearchAccountAction } from "@components/features/menu/SearchAccountAction";

import { Suspense, useCallback, useEffect, useMemo, useState, type ComponentProps } from "react";
import dynamic from "next/dynamic";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";

import { usePopup } from "@behindthemusictree/grow-core/popup";
import {
  useVisibleGenres,
  CriteriaMinimum,
  hasMainstreamPopRoot,
  buildGenreClassification,
  GenreUuidSchema,
  type GenreUuid,
} from "@behindthemusictree/grow-core/genre-tree";
import {
  GenreTreeViewSkeleton,
  type FocusChangeReason,
  type GenreTreeLayout,
  type ParentChange,
  type GenreTreeShareTarget,
  type GenreSearchGroupsProps,
  useGenreRemoteSearchGroup,
} from "@behindthemusictree/grow-ui/genre-tree";
import { useUpdateGenreParent } from "@hooks/curation/useUpdateGenreParent";
import GenreCreationPopup from "@components/ui/popup/child/GenreCreationPopup";
import GenreRenamePopup from "@components/ui/popup/child/GenreRenamePopup";
import { GenreCurationProvider } from "@components/features/genre-curation/GenreCurationProvider";
import GenreDangerZone from "@components/features/genre-curation/GenreDangerZone";
import GenreSummaryEditor from "@components/features/genre-curation/GenreSummaryEditor";
import EssentialSongsEditor from "@components/features/genre-curation/EssentialSongsEditor";
import SongCheckbox from "@components/features/genre-curation/SongCheckbox";
import SongRowActions from "@components/features/genre-curation/SongRowActions";
import SelectionBar from "@components/features/genre-curation/SelectionBar";
import { useEntityDocumentTitle } from "@hooks/useEntityDocumentTitle";
import { useCenterColumn } from "@hooks/useCenterColumn";
import { updateUrlQuery, type UrlQueryMethod } from "@lib/urlQuery";
import {
  ABOUT_PARAM,
  ARTIST_PARAM,
  GENRE_PARAM,
  LAYOUT_PARAM,
  PATH_PARAM,
  SIZE_PARAM,
  SONG_PARAM,
  VIEW_PARAM,
  WORLD_ROOT_WIKIDATA_ID,
  ZOOM_PARAM,
  useGenreTreeUrlState,
} from "@hooks/useGenreTreeUrlState";
import { usePlayerPanel } from "@contexts/PlayerPanelProvider";
import { useViewState } from "@contexts/ViewStateProvider";
import AboutContent from "@components/features/about/AboutContent";
import GenreHistory from "@components/features/genre-tree/GenreHistory";
import { renderArtistLink } from "@components/features/artist/renderArtistLink";
import { renderPlaceLink } from "@components/features/artist/renderPlaceLink";
import { renderSongLink } from "@components/features/song/renderSongLink";
import { Page } from "@behindthemusictree/ui";
import { useIsAdmin } from "@hooks/useIsAdmin";
import { regionMapLookup } from "@lib/region-map-index";
import { useRegionMapIndex } from "@hooks/useRegionMap";
import { usePlaceSearchGroup } from "@components/features/search/useRegionSearchGroups";
import { mapRegionHref } from "@lib/searchHrefs";
import { isGenrePath, zoomForLayout } from "@lib/genrePaths";
import type { Region } from "@schemas/api/region-map";
import { getGrowBackendBaseUrl } from "@lib/site-urls";
import { trackEvent } from "@lib/analytics";

// `ssr:false` on next/dynamic below only skips the wrapped component itself — Next.js still
// invokes this `loading` fallback on the server. GenreTreeViewSkeleton (the Pop/Core shape,
// built on GenreTreeWheelSkeleton) rounds its SVG coordinates well below float precision
// noise, so it renders byte-identically on server and client and can safely SSR.
function GenreTreeViewLoadingFallback() {
  return (
    <div className="relative flex h-full flex-col">
      <div className="actions-container absolute left-5 top-5 z-30 flex justify-start">
        <div className="flex justify-start" />
      </div>
      <GenreTreeViewSkeleton />
    </div>
  );
}

const GenreTreeView = dynamic(
  () => import("@behindthemusictree/grow-ui/genre-tree").then((mod) => mod.GenreTreeView),
  { ssr: false, loading: () => <GenreTreeViewLoadingFallback /> },
);

type ZoomableGenreTreeViewProps = Omit<
  ComponentProps<typeof GenreTreeView>,
  | "onSelectedGenreUuidChange"
  | "focusNodeId"
  | "onFocusNodeChange"
  | "artistSearch"
  | "onArtistSelect"
  | "artistSearchBaseUrl"
  | "artistUuid"
  | "onArtistUuidChange"
  | "artistExpanded"
  | "onArtistExpandedChange"
  | "songUuid"
  | "onSongUuidChange"
  | "songExpanded"
  | "onSongExpandedChange"
> & {
  setSelectedGenreUuid: (id: GenreUuid | null, method?: "push" | "replace") => void;
  artistUuid: string | null;
  setArtistUuid: (uuid: string | null, method?: "push" | "replace") => void;
  songUuid: string | null;
  setSongUuid: (uuid: string | null, method?: "push" | "replace") => void;
  focus?: {
    focusNodeId: string | null;
    onFocusNodeChange: (nodeId: string | null, reason: FocusChangeReason) => void;
  };
};

function ZoomableGenreTreeView({
  setSelectedGenreUuid,
  artistUuid,
  setArtistUuid,
  songUuid,
  setSongUuid,
  focus,
  ...viewProps
}: ZoomableGenreTreeViewProps) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const getShareUrl = useCallback(
    (target: GenreTreeShareTarget) => {
      const params = new URLSearchParams(searchParams.toString());
      params.delete(SONG_PARAM);
      params.delete(PATH_PARAM);
      params.delete(LAYOUT_PARAM);
      params.delete(VIEW_PARAM);
      params.delete(ZOOM_PARAM);
      params.delete(SIZE_PARAM);
      if (target.kind === "genre") {
        params.set(GENRE_PARAM, target.genreUuid);
        params.delete(ARTIST_PARAM);
        if (target.artistUuid) params.set(ARTIST_PARAM, target.artistUuid);
      } else if (target.kind === "artist") {
        params.set(ARTIST_PARAM, target.uuid);
        params.delete(GENRE_PARAM);
      } else {
        params.set(SONG_PARAM, target.uuid);
        params.delete(ARTIST_PARAM);
        params.delete(GENRE_PARAM);
      }
      params.delete(ABOUT_PARAM);
      const query = params.toString();
      return query ? `${pathname}?${query}` : pathname;
    },
    [pathname, searchParams],
  );
  const about = searchParams.has(ABOUT_PARAM);
  const { selectedGenreUuid, expanded: detailExpanded = false, onExpandedChange: setDetailExpanded } = viewProps;
  const [detailCollapsed, setDetailCollapsed] = useState(false);
  const { isExpanded: tracklistExpanded, setExpanded: setTracklistExpanded } = usePlayerPanel();

  const closeAbout = useCallback(
    (method: UrlQueryMethod = "push") => updateUrlQuery((params) => params.delete(ABOUT_PARAM), method, pathname),
    [pathname],
  );

  // Kept apart from the genre panel's state, which the tree owns for non-admins.
  const [artistExpanded, setArtistExpanded] = useState(false);
  const [songExpanded, setSongExpanded] = useState(false);
  const collapseDetail = useCallback(
    (expanded: boolean) => {
      setDetailExpanded?.(expanded);
      setArtistExpanded(expanded);
      setSongExpanded(expanded);
    },
    [setDetailExpanded],
  );
  useCenterColumn({
    about,
    closeAbout: () => closeAbout("replace"),
    detailExpanded: detailExpanded || artistExpanded || songExpanded,
    setDetailExpanded: collapseDetail,
    tracklistExpanded,
    setTracklistExpanded,
  });

  useEffect(() => {
    setDetailCollapsed(false);
  }, [selectedGenreUuid, artistUuid, songUuid]);

  useEffect(() => {
    setArtistExpanded(false);
  }, [artistUuid]);

  useEffect(() => {
    setSongExpanded(false);
  }, [songUuid]);

  // The About link only adds its own param, so a stale genre or artist is dropped here.
  useEffect(() => {
    if (about && songUuid) setSongUuid(null, "replace");
    else if (about && artistUuid) setArtistUuid(null, "replace");
    else if (about && selectedGenreUuid) setSelectedGenreUuid(null, "replace");
  }, [about, artistUuid, songUuid, selectedGenreUuid, setArtistUuid, setSongUuid, setSelectedGenreUuid]);

  // The genre panel is displayed over an artist or song, so the tab names what is displayed (as on the map).
  useEntityDocumentTitle(selectedGenreUuid ? null : artistUuid, selectedGenreUuid ? null : songUuid);

  const handleSelectedGenreUuidChange = useCallback(
    (id: GenreUuid | null, method?: "push" | "replace") => {
      // Folding a root clears a selection inside it in place: the panel keeps its state.
      if (method !== "replace") setDetailCollapsed(false);
      setSelectedGenreUuid(id, method);
      if (id !== null) trackEvent("genre_select");
    },
    [setSelectedGenreUuid],
  );

  const overlayPanel = about
    ? { title: "TheMusicTree", content: <AboutContent onClose={() => closeAbout()} />, onClose: () => closeAbout() }
    : undefined;
  const sharedProps = {
    ...viewProps,
    onSelectedGenreUuidChange: handleSelectedGenreUuidChange,
    overlayPanel,
    collapsed: detailCollapsed,
    onCollapsedChange: setDetailCollapsed,
    placement: "regions" as const,
    searchTrailingAction: <SearchAccountAction />,
    searchFullWidthBreakpoint: "sm" as const,
    showDisplayOptions: false,
    artistUuid,
    onArtistUuidChange: setArtistUuid,
    artistExpanded,
    onArtistExpandedChange: setArtistExpanded,
    songUuid,
    onSongUuidChange: setSongUuid,
    songExpanded,
    onSongExpandedChange: setSongExpanded,
    getShareUrl,
  };

  return focus ? <GenreTreeView {...sharedProps} {...focus} /> : <GenreTreeView {...sharedProps} />;
}

export default function GenreTreePage() {
  return (
    <Page title="Genre Tree" layout="canvas" visuallyHiddenTitle data-page="genre-tree">
      <GenreCurationProvider>
        {/* useSearchParams needs a Suspense boundary when the route is prerendered. */}
        <Suspense fallback={<GenreTreeViewLoadingFallback />}>
          <GenreTreePageContent />
        </Suspense>
      </GenreCurationProvider>
    </Page>
  );
}

function GrowSearchGroups({ query, focused, children, onSelectGenre }: GenreSearchGroupsProps) {
  const router = useRouter();
  const getBackendBaseUrl = getGrowBackendBaseUrl;
  // Place data is fetched once the search box is first focused.
  const regionIndex = useRegionMapIndex(focused);
  const regions = useMemo(
    () => (regionIndex.data ? regionMapLookup(regionIndex.data) : null),
    [regionIndex.data],
  );
  const places = usePlaceSearchGroup(
    regions,
    { ready: !regionIndex.isPending, isError: regionIndex.isError, retry: regionIndex.refetch },
    query,
    useCallback((region: Region) => router.push(mapRegionHref(region.id)), [router]),
  );
  const regionGenreGroup = useGenreRemoteSearchGroup(getBackendBaseUrl, query,
    (genre) => onSelectGenre(GenreUuidSchema.parse(genre.uuid)),
    { key: "regional-genres", treeName: "regional", label: "Regional genres", enabled: focused },
  );
  const extraSearchGroups = useMemo(
    () => [places, regionGenreGroup].filter((group) => group !== undefined),
    [places, regionGenreGroup],
  );

  return children(extraSearchGroups);
}

function GenreTreePageContent() {
  const getBackendBaseUrl = getGrowBackendBaseUrl;
  const isAdmin = useIsAdmin();
  const { showPopup, hidePopup } = usePopup();
  const [expanded, setExpanded] = useState(false);
  const {
    selectedGenreUuid,
    setSelectedGenreUuid,
    artistUuid,
    setArtistUuid,
    songUuid,
    setSongUuid,
    sizeMetric,
    setSizeMetric,
    focusNodeId,
    setFocus,
    selectedPath,
    setSelectedPath,
    layout,
    setLayout,
    defaultViewport,
    currentView,
    onViewportChange,
    onWorldSubtreeToggle,
  } = useGenreTreeUrlState();
  const { worldSubtreeExpanded, setWorldSubtreeExpanded, rememberFraming } = useViewState();

  // Only the Tree URL writes this memory: Map reads it on the link back, so a cleared param must clear it here too.
  useEffect(() => {
    rememberFraming({
      view: currentView,
      zoom: focusNodeId,
      layout: layout === "merged" ? layout : null,
      path: selectedPath,
    });
  }, [currentView, focusNodeId, layout, selectedPath, rememberFraming]);

  // Shares the react-query cache with GenreTreeView's internal fetches (same queryKeys), so this
  // doesn't trigger extra network requests. Also checks the tree can be shown in pop-core.
  // Same query as the rendered view, so node ids are genre UUIDs and the admin slots see what is drawn.
  const {
    nodes: treeNodes,
    edges: treeEdges,
    isLoading: isLoadingTree,
  } = useVisibleGenres({
    scope: "reference",
    getBackendBaseUrl,
    artistUuid,
  });

  const classification = useMemo(() => buildGenreClassification(treeNodes, treeEdges), [treeNodes, treeEdges]);
  const genreByUuid = classification.nodesByUuid;

  const canShowPopCore = useMemo(
    () => hasMainstreamPopRoot(classification.rootIds.map((uuid) => classification.nodesByUuid.get(uuid)!)),
    [classification],
  );

  // No data after loading means the fetch failed; GenreTreeView surfaces that error itself.
  if (!isLoadingTree && treeNodes.length > 0 && !canShowPopCore) {
    throw new Error('Cannot show "pop-core" view: the loaded genre tree has no "Mainstream Pop" root');
  }

  // Only the loaded tree can tell a stale or hand-edited path from a valid one.
  useEffect(() => {
    if (!selectedPath || isLoadingTree || treeNodes.length === 0) return;
    if (!isGenrePath(classification, selectedPath, selectedGenreUuid)) setSelectedPath(null);
  }, [classification, isLoadingTree, treeNodes, selectedPath, selectedGenreUuid, setSelectedPath]);

  const handleLayoutChange = useCallback(
    (next: GenreTreeLayout) =>
      setLayout(next, focusNodeId ? zoomForLayout(classification, focusNodeId, next) : null),
    [classification, focusNodeId, setLayout],
  );

  const showCriteriaCreationPopup = useCallback(
    (parent: CriteriaMinimum) => showPopup(<GenreCreationPopup parent={parent} onClose={hidePopup} />),
    [hidePopup, showPopup],
  );

  const showGenreRenamePopup = useCallback(
    (genre: CriteriaMinimum) => showPopup(<GenreRenamePopup genre={genre} onClose={hidePopup} />),
    [hidePopup, showPopup],
  );

  const updateGenreParent = useUpdateGenreParent();
  const handleParentChanged = useCallback(
    ({ genre, from, to }: ParentChange) => {
      const nameOf = (uuid: string) => genreByUuid.get(uuid)?.name;
      const toName = to ? nameOf(to) : undefined;
      const fromName = from ? nameOf(from) : undefined;
      // The change is already saved; a name missing from this page's filtered list only costs the Undo.
      if (!to || !toName) {
        toast.success("Parent change saved for the next graph import");
        return;
      }
      toast.success(`Parent set to ${toName} for the next graph import`, {
        action:
          from && from !== to && fromName
            ? {
                label: "Undo",
                onClick: () =>
                  updateGenreParent.mutate({
                    uuid: genre,
                    parent: { uuid: from, name: fromName },
                    previous: { uuid: to, name: toName },
                  }),
              }
            : undefined,
      });
    },
    [genreByUuid, updateGenreParent],
  );

  // `satisfies` because a JSX spread skips the excess-property check, which let removed slots linger unnoticed.
  const curation = isAdmin
    ? ({
        expanded,
        onExpandedChange: setExpanded,
        onParentChanged: handleParentChanged,
        renderDangerZone: (node: { id: string; genreId?: string }) => {
          const genre = genreByUuid.get(node.genreId ?? node.id);
          if (!genre) return null;
          const parentUuids = classification.parentIdsByChild.get(genre.uuid) ?? [];
          const parent = parentUuids.length === 1 ? genreByUuid.get(parentUuids[0]) : undefined;
          return (
            <GenreDangerZone
              key={genre.uuid}
              genre={{ uuid: GenreUuidSchema.parse(genre.uuid), name: genre.name }}
              parent={parent ? { uuid: parent.uuid, name: parent.name } : null}
              onRemoved={() => setSelectedGenreUuid(parent ? GenreUuidSchema.parse(parent.uuid) : null, "replace")}
            />
          );
        },
        renderSummary: (overview: ComponentProps<typeof GenreSummaryEditor>["overview"]) => (
          <GenreSummaryEditor overview={overview} />
        ),
        renderEssentialTracks: (overview: ComponentProps<typeof EssentialSongsEditor>["overview"]) => (
          <EssentialSongsEditor overview={overview} />
        ),
        renderSongLeading: (song: ComponentProps<typeof SongCheckbox>["song"], index: number) => (
          <SongCheckbox song={song} index={index} />
        ),
        renderSongActions: (song: ComponentProps<typeof SongRowActions>["song"]) => <SongRowActions song={song} />,
        renderTracksToolbar: () => <SelectionBar />,
      } satisfies Partial<ComponentProps<typeof GenreTreeView>>)
    : {};

  return (
    <ZoomableGenreTreeView
      scope="reference"
      handleGenreCreationAction={showCriteriaCreationPopup}
      handleGenreRenameAction={showGenreRenamePopup}
      getBackendBaseUrl={getBackendBaseUrl}
      readOnly={!isAdmin}
      selectedGenreUuid={selectedGenreUuid}
      setSelectedGenreUuid={setSelectedGenreUuid}
      artistUuid={artistUuid}
      setArtistUuid={setArtistUuid}
      songUuid={songUuid}
      setSongUuid={setSongUuid}
      sizeMetric={sizeMetric}
      onSizeMetricChange={setSizeMetric}
      focus={{ focusNodeId, onFocusNodeChange: setFocus }}
      selectedPath={selectedPath}
      onSelectedPathChange={setSelectedPath}
      layout={layout}
      onLayoutChange={handleLayoutChange}
      defaultViewport={defaultViewport}
      onViewportChange={onViewportChange}
      worldSubtree={{
        rootWikidataId: WORLD_ROOT_WIKIDATA_ID,
        onToggle: onWorldSubtreeToggle,
        defaultExpanded: worldSubtreeExpanded,
        onExpandedChange: setWorldSubtreeExpanded,
      }}
      renderGenreDetailExtras={isAdmin ? (overview) => <GenreHistory genreUuid={overview.uuid} /> : undefined}
      renderArtistLink={renderArtistLink}
      renderSongLink={renderSongLink}
      renderPlaceLink={renderPlaceLink}
      SearchGroups={GrowSearchGroups}
      {...curation}
    />
  );
}
