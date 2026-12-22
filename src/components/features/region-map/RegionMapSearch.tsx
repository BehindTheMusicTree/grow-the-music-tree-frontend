"use client";

import { useCallback, useMemo, useState } from "react";
import { useFetchGenreDetail, useArtist, useSong, useSearchQueryState, GenreUuidSchema, type GenreUuid } from "@behindthemusictree/grow-core/genre-tree";
import { SearchBox, useArtistSearchGroup, useGenreRemoteSearchGroup, useSongSearchGroup } from "@behindthemusictree/grow-ui/genre-tree";
import { useSheetViewport } from "@behindthemusictree/ui";
import { PHONE_LANDSCAPE_QUERY, useMediaQuery } from "@hooks/useMediaQuery";
import { useRegionGenreIndex } from "@components/features/search/useRegionGenreIndex";
import { usePlaceSearchGroup, useRegionGenreSearchGroup } from "@components/features/search/useRegionSearchGroups";
import { getGrowBackendBaseUrl } from "@lib/site-urls";
import type { Region, RegionMapIndex } from "@schemas/api/region-map";
import { useRegionOverview } from "./useRegionOverview";
import { useRegionLexicon } from "./useRegionLexiconEntry";
import { SearchAccountAction } from "@components/features/menu/SearchAccountAction";

type Props = {
  index: RegionMapIndex;
  regions: ReadonlyMap<string, Region>;
  /** Opens the region (and genre) in the panel and frames the region. */
  onPick: (regionId: string | null, genreUuid: GenreUuid | null) => void;
  onPickArtist: (artistUuid: string) => void;
  onPickSong: (songUuid: string) => void;
  selectedRegion: Region | undefined;
  selectedGenreUuid: string | null;
  selectedArtistUuid: string | null;
  selectedSongUuid: string | null;
  /** Called by the clear button, shown only while a panel is open. */
  onClosePanel: () => void;
  className?: string;
};

/** Places, region genres, other genres, artists and songs in one box. The lexicon loads on the first focus. */
export default function RegionMapSearch({ index, regions, onPick, onPickArtist, onPickSong, selectedRegion, selectedGenreUuid, selectedArtistUuid, selectedSongUuid, onClosePanel, className }: Props) {
  const [focused, setFocused] = useState(false);
  const lexicon = useRegionLexicon(focused);
  const entries = useRegionGenreIndex(index, lexicon.entries);
  const source = { ready: !lexicon.isPending, isError: lexicon.isError, retry: lexicon.retry };
  const lexiconUuids = useMemo(() => new Set(entries.map((entry) => entry.genre.uuid)), [entries]);

  const genreDetail = useFetchGenreDetail(selectedGenreUuid, "reference", getGrowBackendBaseUrl);
  const selectedGenre = genreDetail.status === "success" ? genreDetail.genre : undefined;
  // The panel shows a genre first, then a song, then an artist, then the region.
  const songOpen = selectedGenreUuid === null && selectedSongUuid !== null;
  const artistOpen = selectedGenreUuid === null && !songOpen && selectedArtistUuid !== null;
  const song = useSong(songOpen ? selectedSongUuid : null, getGrowBackendBaseUrl);
  const artist = useArtist(artistOpen ? selectedArtistUuid : null, getGrowBackendBaseUrl);
  const regionOverview = useRegionOverview(selectedGenreUuid === null && !songOpen && !artistOpen ? selectedRegion : undefined);
  let selectedName: string | null;
  if (selectedGenreUuid !== null) selectedName = selectedGenre?.name ?? null;
  else if (songOpen) selectedName = song.status === "success" ? song.song.title : null;
  else if (artistOpen) selectedName = artist.status === "success" ? artist.artist.name : null;
  else selectedName = regionOverview.panelName;
  const panelOpen = selectedRegion !== undefined || selectedGenreUuid !== null || songOpen || artistOpen;
  // Below md, or in phone landscape, the panel header carries the title and Close, so the search field stays empty.
  const phoneLandscape = useMediaQuery(PHONE_LANDSCAPE_QUERY);
  const titleInSearch = !useSheetViewport() && !phoneLandscape;
  const shownName = titleInSearch ? selectedName : null;
  const { query, setQuery, isTyping, clear } = useSearchQueryState({ selectedName: shownName, onClear: onClosePanel });
  const text = isTyping ? query : "";
  const places = usePlaceSearchGroup(regions, { ready: true, isError: false }, text, useCallback((region: Region) => onPick(region.id, null), [onPick]));
  const regionGenres = useRegionGenreSearchGroup(entries, source, text, useCallback((entry) => onPick(null, GenreUuidSchema.parse(entry.genre.uuid)), [onPick]));
  const otherGenres = useGenreRemoteSearchGroup(
    getGrowBackendBaseUrl,
    text,
    (genre) => onPick(null, GenreUuidSchema.parse(genre.uuid)),
    {
      key: "other-genres",
      label: "Other genres",
      enabled: focused,
      filter: (genre) => !lexiconUuids.has(genre.uuid),
    },
  );
  const artists = useArtistSearchGroup(getGrowBackendBaseUrl, text, (picked) => onPickArtist(picked.uuid), focused);
  const songs = useSongSearchGroup(getGrowBackendBaseUrl, text, (picked) => onPickSong(picked.uuid), focused);

  const groups = [places, regionGenres, otherGenres, artists, songs].filter((group) => group !== undefined);

  return (
    <div data-panel-search className={className}>
      <SearchBox
        trailingAction={<SearchAccountAction />}
        trailingActionBreakpoint="md"
        label="Search the map"
        placeholder="Search places, genres, artists, songs"
        value={query}
        onValueChange={setQuery}
        onClear={panelOpen && titleInSearch ? clear : undefined}
        clearLabel="Close panel"
        groups={groups}
        onPicked={() => setQuery(shownName ?? "")}
        onFocus={() => setFocused(true)}
      />
    </div>
  );
}
