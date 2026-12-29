"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { GenreUuidSchema, useFetchGenreDetail } from "@behindthemusictree/grow-core/genre-tree";
import { EntityDetailPanel, GenreDetailPanel, RegionGlobeIcon } from "@behindthemusictree/grow-ui/genre-tree";
import { getGrowBackendBaseUrl } from "@lib/site-urls";
import { collapseEdgeTab } from "@utils/collapseEdgeTab";
import { usePlaybackContext } from "@behindthemusictree/grow-core/transport";
import { Breadcrumb, DetailPanel, DetailPanelSearchLayout } from "@behindthemusictree/ui";
import { regionMapLookup } from "@lib/region-map-index";
import { useRegionMapIndex } from "@hooks/useRegionMap";
import { usePlayerPanel } from "@contexts/PlayerPanelProvider";
import { useIsAdmin } from "@hooks/useIsAdmin";
import { useEntityDocumentTitle } from "@hooks/useEntityDocumentTitle";
import AboutContent from "@components/features/about/AboutContent";
import { ViewSkeleton } from "@components/ui/ViewSkeleton";
import GenreHistory from "@components/features/genre-tree/GenreHistory";
import { renderArtistLink } from "@components/features/artist/renderArtistLink";
import { renderPlaceLink } from "@components/features/artist/renderPlaceLink";
import { renderSongLink } from "@components/features/song/renderSongLink";
import { useRegionGenreIndex } from "@components/features/search/useRegionGenreIndex";
import { useRegionLexicon } from "./useRegionLexiconEntry";
import type { GenreTreeShareTarget } from "@behindthemusictree/grow-ui/genre-tree";
import type { Region, RegionMapIndex } from "@schemas/api/region-map";
import RegionDetailPanel from "./RegionDetailPanel";
import RegionMapSearch from "./RegionMapSearch";
import type { FocusRequest } from "@behindthemusictree/region-map";
import { RegionMapCreditLabel, RegionMapSources } from "./RegionMapCredits";
import { ancestry, homeCenter } from "@behindthemusictree/region-map/layers";
import { useNightMode } from "@contexts/NightModeProvider";
import { publicEnv } from "@lib/env";
import { serializeCamera, useRegionMapUrlState, type Camera } from "./useRegionMapUrlState";
import { useViewState } from "@contexts/ViewStateProvider";
import { WORLD_ROOT_WIKIDATA_ID } from "@hooks/useGenreTreeUrlState";

const RegionMapCanvas = dynamic(() => import("@behindthemusictree/region-map"), {
  ssr: false,
  loading: () => <RegionMapSkeleton />,
});

const RegionMapSkeleton = () => <ViewSkeleton label="Loading region map" className="rounded-lg max-md:rounded-none" />;

export default function RegionMapView() {
  const { data: index, isPending, isError } = useRegionMapIndex();

  if (isPending) return <RegionMapSkeleton />;
  if (isError) return <p className="text-red-600">Could not load the region map.</p>;
  if (index === null) return null;
  return <LoadedRegionMap sourceIndex={index} />;
}

function LoadedRegionMap({ sourceIndex }: { sourceIndex: RegionMapIndex }) {
  const { index, hiddenIds } = useMemo(() => {
    const hiddenIds = sourceIndex.regions.filter((region) => region.isFormerState).map((region) => region.id);
    if (hiddenIds.length === 0) return { index: sourceIndex, hiddenIds };
    const hidden = new Set(hiddenIds);
    return {
      hiddenIds,
      index: {
        ...sourceIndex,
        regions: sourceIndex.regions.filter((region) => !hidden.has(region.id)),
        worldChildIds: sourceIndex.worldChildIds.filter((id) => !hidden.has(id)),
      },
    };
  }, [sourceIndex]);
  const isAdmin = useIsAdmin();
  const { nightMode } = useNightMode();
  const { state, update } = useRegionMapUrlState();
  const pathname = usePathname();
  const regions = regionMapLookup(index);
  const selected = state.region === null ? undefined : regions.get(state.region);

  // The URL camera wins; else the selection. A selection carried in with About is dropped below, so it must not frame the globe either.
  const [initial] = useState(() => {
    const target = selected && !state.about ? selected.id : null;
    return {
      camera: state.at,
      focus:
        state.at === null && target !== null && regions.get(target)?.boundaryStatus !== "missing"
          ? { ids: [target], seq: 0 }
          : null,
    };
  });
  const [focus, setFocus] = useState<FocusRequest | null>(initial.focus);
  // With neither a URL camera nor a target region, the globe opens turned towards the visitor's country. It is
  // resolved once, so a later refetch of the playback context never moves the globe under the visitor.
  const playback = usePlaybackContext();
  const opensOnHome = initial.camera === null && initial.focus === null;
  const homeSettled = !opensOnHome || playback.ready || playback.error !== null;
  const home = useRef<{ center: [number, number] | null } | null>(null);
  if (home.current === null && homeSettled) {
    home.current = { center: opensOnHome ? homeCenter(playback.country, regions) : null };
  }
  // Region and genre of the last framing, so the effects below only fly for selections that did not already
  // call `flyTo` themselves (search and breadcrumb picks); map clicks, back/forward and edited URLs fly here.
  const lastFlown = useRef<string | null>(state.region);
  const lastGenreFlown = useRef<string | null>(
    state.at === null && selected === undefined ? null : state.genre,
  );
  const flyTo = useCallback((ids: readonly string[]) => {
    lastFlown.current = ids.length === 1 ? ids[0] : null;
    if (ids.length === 1 && regions.get(ids[0])?.boundaryStatus === "missing") return;
    setFocus((current) => ({ ids, seq: (current?.seq ?? 0) + 1 }));
  }, [regions]);

  const [collapsed, setCollapsed] = useState(false);
  const [drawn, setDrawn] = useState(false);
  const [webglFailed, setWebglFailed] = useState(false);
  const selectedId = state.region;
  // Only a well-formed uuid can be shared or looked up in the lexicon; the panel itself says when a genre is not found.
  const genreUuid = state.genre === null ? null : GenreUuidSchema.safeParse(state.genre).data ?? null;
  const selectedExists = selected !== undefined;
  // Keyed on what is shown, so another selection starts compact.
  const panelKey = state.genre !== null ? `genre:${state.genre}` : selected ? `region:${selected.id}` : null;
  const [expandedKey, setExpandedKey] = useState<string | null>(null);
  const expanded = panelKey !== null && expandedKey === panelKey;
  const onExpandedChange = (on: boolean) => setExpandedKey(on ? panelKey : null);
  useEffect(() => {
    if (selectedId === null) lastFlown.current = null;
    else if (selectedExists && selectedId !== lastFlown.current) flyTo([selectedId]);
  }, [selectedId, selectedExists, flyTo]);

  // A genre selected from anywhere (family links, URL) frames the region the map lists it under.
  const lexicon = useRegionLexicon(genreUuid !== null);
  const genreEntries = useRegionGenreIndex(index, lexicon.entries);
  const genreRegions = useMemo(
    () => (state.genre === null ? [] : (genreEntries.find((entry) => entry.genre.uuid === state.genre)?.regions ?? [])),
    [genreEntries, state.genre],
  );
  const highlightIds = useMemo(() => genreRegions.map((region) => region.id), [genreRegions]);
  // Keep the current framing when the selected region already lists the genre.
  const frameIds = useMemo(
    () => (selectedId !== null && highlightIds.includes(selectedId) ? [] : highlightIds),
    [highlightIds, selectedId],
  );
  useEffect(() => {
    if (state.genre === null) {
      lastGenreFlown.current = null;
      return;
    }
    if (state.about || frameIds.length === 0 || state.genre === lastGenreFlown.current) return;
    lastGenreFlown.current = state.genre;
    flyTo(frameIds);
  }, [state.about, state.genre, frameIds, flyTo]);
  useEffect(() => {
    setCollapsed(false);
  }, [selectedId, state.genre, state.artist, state.song, state.about]);
  // The About link keeps the query, so a selection it carries in is dropped here, as the tree does for its About.
  const hasEntitySelection = state.region !== null || state.genre !== null || state.artist !== null || state.song !== null;
  useEffect(() => {
    if (state.about && hasEntitySelection) update({ region: null, genre: null, artist: null, song: null }, "replace");
  }, [state.about, hasEntitySelection, update]);
  const closeAbout = useCallback(() => update({ about: false }), [update]);
  // The player's expanded tracklist shares the map's space with About, so the two never stay open together: About wins when it opens, and expanding the tracklist closes About.
  const { isExpanded: playerExpanded, setExpanded: setPlayerExpanded } = usePlayerPanel();
  const wasPlayerExpanded = useRef(playerExpanded);
  useEffect(() => {
    const expandedNow = playerExpanded && !wasPlayerExpanded.current;
    wasPlayerExpanded.current = playerExpanded;
    if (!state.about) return;
    if (expandedNow) closeAbout();
    else setPlayerExpanded(false);
  }, [playerExpanded, state.about, closeAbout, setPlayerExpanded]);
  // The panel shows the genre over an artist or song, so the tab names what is displayed.
  useEntityDocumentTitle(state.genre === null ? state.artist : null, state.genre === null ? state.song : null);
  // Remembers the camera with the selection it was settled on, so the Tree → Map link can restore it. Comparing the
  // serialized camera keeps a new Camera object per render from re-running this effect.
  const { rememberMapSnapshot } = useViewState();
  const cameraAt = state.at === null ? null : serializeCamera(state.at);
  useEffect(() => {
    rememberMapSnapshot(
      cameraAt === null ? null : { at: cameraAt, genre: state.genre, artist: state.artist, song: state.song },
    );
  }, [cameraAt, state.genre, state.artist, state.song, rememberMapSnapshot]);
  const getShareUrl = useCallback(
    (target: GenreTreeShareTarget) => {
      const params = new URLSearchParams();
      if (target.kind === "genre") params.set("genre", target.genreUuid);
      else params.set(target.kind, target.uuid);
      return `${pathname}?${params.toString()}`;
    },
    [pathname],
  );
  const genreShareTarget: GenreTreeShareTarget | undefined =
    genreUuid === null ? undefined : { kind: "genre", genreUuid, name: "Genre", scope: "reference", artistUuid: null };
  const genreHasNoRegion =
    genreUuid !== null && !lexicon.isPending && !lexicon.isError && !genreEntries.some((entry) => entry.genre.uuid === genreUuid);
  // World music stands for the whole map, so it is never a genre without a region. The panel shares this query.
  const unplacedGenre = useFetchGenreDetail(genreHasNoRegion && !selected ? genreUuid : null, "reference", getGrowBackendBaseUrl);
  const isWorldMusic = unplacedGenre.status === "success" && unplacedGenre.genre.wikidataId === WORLD_ROOT_WIKIDATA_ID;
  const showsNoRegionNotice = genreHasNoRegion && !selected && unplacedGenre.status !== "loading" && !isWorldMusic;

  const invalidRegion = state.region !== null && selected === undefined;
  useEffect(() => {
    if (invalidRegion) update({ region: null }, "replace");
  }, [invalidRegion, update]);

  // Panning is not navigation: the camera replaces the history entry instead of adding one.
  const onCameraChange = useCallback((at: Camera) => update({ at }, "replace"), [update]);

  const select = (region: Pick<Region, "id">) => { setCollapsed(false); update({ region: region.id, genre: null }); };
  const clearSelection = () => {
    if (state.region !== null || state.genre !== null || state.artist !== null || state.song !== null) {
      update({ region: null, genre: null, artist: null, song: null });
    }
  };
  const pick = useCallback(
    (regionId: string | null, genre: string | null) => {
      setCollapsed(false);
      update({ ...(regionId !== null ? { region: regionId } : {}), genre });
      if (regionId !== null) {
        lastGenreFlown.current = genre;
        flyTo([regionId]);
      } else if (genre !== null && genre === state.genre && frameIds.length > 0) {
        // The genre is already open, so the framing effect will not run again: reframe it for the visitor.
        flyTo(frameIds);
      }
    },
    [update, flyTo, state.genre, frameIds],
  );
  const trail = selected ? ancestry(selected, regions) : [];

  // The mobile sheet's visible top, so map controls sit above it at every detent (title, peek, full).
  const sheetRootRef = useRef<HTMLDivElement>(null);
  const panelReady = home.current !== null;
  useEffect(() => {
    const root = sheetRootRef.current;
    const panel = root?.querySelector<HTMLElement>("[data-detail-panel]");
    if (!root || !panel || collapsed) return;
    const measure = () => {
      // Mid-drag only the zoom controls follow, and touch hides them: skip the per-frame style recalculation.
      if (panel.hasAttribute("data-sheet-resizing") && window.matchMedia("(pointer: coarse)").matches) return;
      const inset = Math.max(0, Math.round(root.getBoundingClientRect().bottom - panel.getBoundingClientRect().top));
      root.style.setProperty("--region-sheet-inset", `${inset}px`);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(root);
    observer.observe(panel);
    // A dragged or released sheet only moves by transform, which no observer reports: follow it frame by frame.
    let frame = 0;
    const follow = () => {
      measure();
      frame = panel.hasAttribute("data-sheet-resizing") && !window.matchMedia("(pointer: coarse)").matches
        ? requestAnimationFrame(follow)
        : 0;
    };
    const mutations = new MutationObserver(() => {
      cancelAnimationFrame(frame);
      follow();
    });
    mutations.observe(panel, { attributes: true, attributeFilter: ["style", "data-sheet-resizing"] });
    return () => {
      observer.disconnect();
      mutations.disconnect();
      cancelAnimationFrame(frame);
      root.style.removeProperty("--region-sheet-inset");
    };
  }, [panelReady, state.about, state.genre, state.artist, state.song, selected, collapsed]);

  if (home.current === null) return <RegionMapSkeleton />;

  return (
    <div className="h-full">
      <DetailPanelSearchLayout ref={sheetRootRef} className="relative h-full max-md:[&_[data-detail-panel][data-sheet-full=true]]:z-30 [[data-sheet-viewport]_&]:[&_[data-detail-panel][data-sheet-full=true]]:z-30">
        <RegionMapCanvas
          tilesBaseUrl={publicEnv.NEXT_PUBLIC_TILES_BASE_URL}
          nightMode={nightMode}
          tileset={index.tileset}
          regions={regions}
          rootIds={index.worldChildIds}
          hiddenIds={hiddenIds}
          selectedId={selected?.id ?? null}
          zoneId={selected?.kind === "zone" ? selected.id : null}
          initialCamera={initial.camera}
          homeCenter={home.current.center}
          focus={focus}
          highlightIds={highlightIds}
          onRegionClick={select}
          onClearSelection={clearSelection}
          onCameraChange={onCameraChange}
          onDrawn={() => setDrawn(true)}
          onWebglFailed={() => setWebglFailed(true)}
        />
        {index.geography !== null && !webglFailed && <RegionMapCreditLabel geography={index.geography} drawn={drawn} />}
        <RegionMapSearch index={index} regions={regions} onPick={pick} onPickArtist={(artist) => { setCollapsed(false); update({ artist }); }} onPickSong={(song) => { setCollapsed(false); update({ song }); }} selectedRegion={selected} selectedGenreUuid={state.genre} selectedArtistUuid={state.artist} selectedSongUuid={state.song} onClosePanel={clearSelection} className="absolute left-[var(--layout-search-inset)] right-[var(--layout-search-inset)] top-[max(var(--layout-search-inset),env(safe-area-inset-top))] z-20 sm:right-auto sm:w-[var(--layout-search-w)] sm:max-md:max-w-sm" />
        {showsNoRegionNotice && (
          <p role="status" className="absolute left-1/2 top-[calc(var(--layout-search-inset)+var(--layout-search-h)+0.5rem)] z-10 max-w-[calc(100%-theme(spacing.6))] -translate-x-1/2 rounded bg-white px-3 py-1 shadow">
            This genre has no region on the map.
          </p>
        )}
        {(selected || isWorldMusic) && (
          <Breadcrumb
            className="absolute left-1/2 top-[calc(var(--layout-search-inset)+var(--layout-search-h)+0.5rem)] z-10 max-w-[calc(100%-theme(spacing.6))] -translate-x-1/2"
            home={{
              label: "World",
              icon: <RegionGlobeIcon className="h-3.5 w-3.5" />,
              onSelect: () => {
                update({ region: null, genre: null, artist: null, song: null });
                flyTo([]);
              },
            }}
            items={trail.map((region) => ({ id: region.id, label: region.name }))}
            onSelect={(id) => {
              setCollapsed(false);
              update({ region: id, genre: null });
              flyTo([id]);
            }}
            onSelectCurrent={() => { setCollapsed(false); if (selected) flyTo([selected.id]); }}
          />
        )}
        {state.about ? (
          <DetailPanel title="TheMusicTree" side="left" onClose={closeAbout} collapsed={collapsed} edgeTab={collapseEdgeTab(collapsed, setCollapsed)}>
            <AboutContent onClose={closeAbout} mapSources={index.geography !== null && <RegionMapSources geography={index.geography} />} />
          </DetailPanel>
        ) : state.genre !== null ? (
          <GenreDetailPanel
            titleInSearch
            genreUuid={state.genre}
            scope="reference"
            getBackendBaseUrl={getGrowBackendBaseUrl}
            onSelectGenre={(genre) => { setCollapsed(false); update({ genre }); }}
            onClose={clearSelection}
            shareUrl={genreShareTarget && getShareUrl(genreShareTarget)}
            shareTarget={genreShareTarget}
            collapsed={collapsed}
            expanded={expanded}
            onExpandedChange={onExpandedChange}
            edgeTab={collapseEdgeTab(collapsed, setCollapsed)}
            extras={{
              renderGenreDetailExtras: isAdmin ? (overview) => <GenreHistory genreUuid={overview.uuid} /> : undefined,
              renderArtistLink,
              renderSongLink,
            }}
          />
        ) : state.song !== null || state.artist !== null ? (
          <EntityDetailPanel
            scope="reference"
            getBackendBaseUrl={getGrowBackendBaseUrl}
            getShareUrl={getShareUrl}
            songUuid={state.song}
            onSongUuidChange={(song) => (song === null ? clearSelection() : update({ song }))}
            artistUuid={state.artist}
            onArtistUuidChange={(artist) => (artist === null ? clearSelection() : update({ artist }))}
            renderArtistLink={renderArtistLink}
            renderSongLink={renderSongLink}
            renderPlaceLink={renderPlaceLink}
            collapsed={collapsed}
            edgeTab={collapseEdgeTab(collapsed, setCollapsed)}
            onSelectGenre={(genre) => { setCollapsed(false); update({ genre: genre.uuid }); }}
          />
        ) : selected ? (
          <RegionDetailPanel
            key={selected.id}
            region={selected}
            collapsed={collapsed}
            onCollapsedChange={setCollapsed}
            expanded={expanded}
            onExpandedChange={onExpandedChange}
            onSelectGenre={(genre) => { setCollapsed(false); update({ genre }); }}
            onZoomTo={(region) => flyTo([region.id])}
            onClose={clearSelection}
          />
        ) : null}
      </DetailPanelSearchLayout>
    </div>
  );
}
