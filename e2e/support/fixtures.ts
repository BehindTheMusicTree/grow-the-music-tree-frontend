import {
  zRegionMapGenresResponse,
  zV1ArtistsRetrieveResponse,
  zV1GenresOverviewRetrieveResponse,
  zV1GenresSelectionCountsGroupedRetrieveResponse,
  zV1GenresSelectionCountsRetrieveResponse,
  zV1GenresTreeRetrieveResponse,
  zV1LibrarySongsRetrieveResponse,
  zV1LibrarySongsSelectionRetrieveResponse,
} from "@behindthemusictree/grow-api";
import {
  ArtistDetailedSchema,
  ReferenceGenreDetailedSchema,
  SongDetailedSchema,
} from "@behindthemusictree/grow-core/genre-tree";
import { RegionMapIndexSchema } from "../../src/schemas/api/region-map";

/**
 * Validates a fixture against the grow-api response schema the app parses it with, and serves it raw: parsed output is
 * not valid input, and a UI-shape schema accepts payloads the app rejects.
 */
const wire = <T>(schema: { parse: (input: unknown) => unknown }, input: T): T => {
  schema.parse(input);
  return input;
};

/**
 * Frozen API world for the browser journeys. Each payload is parsed with the schema the app parses it with, so a
 * fixture that drifts from the contract fails here instead of surfacing as a confusing panel error.
 */

const NOW = "2026-01-01T00:00:00.000Z";
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

export const ids = {
  rock: uuid(1),
  punk: uuid(2),
  jazz: uuid(3),
  pop: uuid(4),
  world: uuid(5),
  andes: uuid(6),
  rockPlaylist: uuid(11),
  punkPlaylist: uuid(12),
  jazzPlaylist: uuid(13),
  popPlaylist: uuid(14),
  worldPlaylist: uuid(15),
  andesPlaylist: uuid(16),
  artist: uuid(21),
  song: uuid(31),
  tileset: "a".repeat(64),
  formerState: "Q15180",
} as const;

/** Punk is placed in France (via its Wikidata id); Jazz has no region. */
export const names = {
  rock: "Rock",
  punk: "Punk",
  jazz: "Jazz",
  pop: "Mainstream Pop",
  world: "World music",
  andes: "Andean music",
  artist: "The Fixtures",
  song: "Frozen Song",
  songTab: "Frozen Song — The Fixtures",
  region: "France",
} as const;

export type GenreKey = "rock" | "punk" | "jazz" | "pop" | "world" | "andes";
export const genreKeys: GenreKey[] = ["rock", "punk", "jazz", "pop", "world", "andes"];

/** Tree nodes are one per classification path, named by its uuids from the root. Punk sits under Rock. */
export const punkNodeId = `${ids.rock}.${ids.punk}`;

/** World is the root the subtree toggle collapses; its Wikidata id is the one the app hard-codes. */
const wikidata: Record<GenreKey, string> = {
  rock: "Q11399",
  punk: "Q3071",
  jazz: "Q8341",
  pop: "Q37073",
  world: "Q205049",
  andes: "Q900101",
};

const criteria = (key: GenreKey) => ({
  uuid: ids[key],
  name: names[key],
  wikidataId: wikidata[key],
  tmtId: null,
  isOverview: false,
});
const playlistRef = (key: GenreKey) => ({ uuid: ids[`${key}Playlist`], name: names[key] });
const counts = { genreOnlyTracksCount: 1, genreAndSubgenresTracksCount: { all: 1 } };
const catalogue = counts;

const treeNode = (key: GenreKey, root: GenreKey) => ({
  uuid: ids[key],
  name: names[key],
  treeName: "global",
  // Deprecated, still required by the response schema: the app must not read them.
  displayParentId: null,
  rootId: null,
  classificationRootId: ids[root],
  scene: null,
  isUnacceptedRoot: false,
  tmtId: null,
  side: null,
  isUmbrella: false,
  wikidataId: wikidata[key],
  viewsCount: 100,
});

const childrenByKey: Partial<Record<GenreKey, GenreKey[]>> = { rock: ["punk"], world: ["andes"] };

const genreDetail = (key: GenreKey, parent: GenreKey | null, root: GenreKey) => ({
  ...criteria(key),
  side: null,
  createdOn: NOW,
  summary: `${names[key]} summary.`,
  parent: parent ? criteria(parent) : null,
  ascendants: parent ? [{ ascendant: criteria(parent), degree: 1 }] : [],
  ancestorEdges: parent ? [{ parentUuid: ids[parent], childUuid: ids[key] }] : [],
  classificationParents: parent ? [{ ...criteria(parent), type: "classification" }] : [],
  classificationRoot: criteria(root),
  root: criteria(root),
  children: (childrenByKey[key] ?? []).map(criteria),
  catalogue,
  criteriaPlaylist: { ...playlistRef(key), ...counts },
  essentialSongs: [],
  locations: [],
  regions: [],
  tracksCount: 1,
  updatedOn: NOW,
});

const artistRef = { uuid: ids.artist, name: names.artist };

export const genreDetails = {
  [ids.rock]: wire(ReferenceGenreDetailedSchema, genreDetail("rock", null, "rock")),
  [ids.punk]: wire(ReferenceGenreDetailedSchema, genreDetail("punk", "rock", "rock")),
  [ids.jazz]: wire(ReferenceGenreDetailedSchema, genreDetail("jazz", null, "jazz")),
  [ids.pop]: wire(ReferenceGenreDetailedSchema, genreDetail("pop", null, "pop")),
  [ids.world]: wire(ReferenceGenreDetailedSchema, genreDetail("world", null, "world")),
  [ids.andes]: wire(ReferenceGenreDetailedSchema, genreDetail("andes", "world", "world")),
};

export const tree = wire(zV1GenresTreeRetrieveResponse, {
  revision: uuid(90),
  nodes: [
    treeNode("rock", "rock"),
    treeNode("punk", "rock"),
    treeNode("jazz", "jazz"),
    treeNode("pop", "pop"),
    treeNode("world", "world"),
    treeNode("andes", "world"),
  ],
  edges: [
    { parentId: ids.rock, childId: ids.punk, type: "classification" },
    { parentId: ids.world, childId: ids.andes, type: "classification" },
  ],
});

export const groupedCounts = wire(zV1GenresSelectionCountsGroupedRetrieveResponse, {
  results: genreKeys.map((key) => ({ genreId: ids[key], catalogueCount: 1, playableCount: 1 })),
});

export const selectionCount = (genreId: string) =>
  wire(zV1GenresSelectionCountsRetrieveResponse, { genreId, catalogueCount: 1, playableCount: 1 });

export const artist = wire(zV1ArtistsRetrieveResponse, {
  ...artistRef,
  musicbrainzArtistId: null,
  type: "group",
  country: "FR",
  beginYear: 1990,
  endYear: null,
  ended: false,
  links: [],
  members: [],
  memberOf: [],
  albums: [],
  tracksCount: 1,
  playableTracksCount: 1,
  image: null,
  origin: { name: "Paris", kind: "City", source: "begin_area", wikidataId: "Q90", longitude: 2.35, latitude: 48.85, regionId: "FR" },
  createdOn: NOW,
  updatedOn: NOW,
});
ArtistDetailedSchema.parse(artist);

export const song = wire(zV1LibrarySongsRetrieveResponse, {
  uuid: ids.song,
  relativeUrl: `/library/songs/${ids.song}/`,
  title: names.song,
  artists: [{ ...artistRef, isSpecialPurpose: false }],
  album: null,
  trackNumber: null,
  genre: criteria("punk"),
  rating: null,
  language: null,
  playlists: [],
  playCount: 0,
  youtubeVideo: {
    id: "dQw4w9WgXcQ",
    unplayableReason: null,
    viewCount: null,
    availability: { status: "eligible", reason: null, country: null },
  },
  youtubeVideoId: "dQw4w9WgXcQ",
  musicbrainzRecordingId: null,
  youtubeUnplayableReason: null,
  createdOn: NOW,
  updatedOn: NOW,
  firstReleaseYear: null,
  essentialGenres: [],
});
SongDetailedSchema.parse(song);

export const lexicon = zRegionMapGenresResponse.parse([
  {
    itemId: wikidata.punk,
    uuid: ids.punk,
    name: names.punk,
    treeName: "global",
    genrePlaylistUuid: ids.punkPlaylist,
    isUmbrella: false,
    viewsCount: 1,
  },
]);

/** One region of a version 2 graph: a current country drawn by its own id, unless overridden. */
export const graphRegion = (id: string, overrides: Record<string, unknown> = {}) => ({
  id,
  name: id,
  kind: "country",
  startYear: null,
  endYear: null,
  parents: [{ id: "world", relation: "cultural" }],
  drawingId: id,
  bbox: [-5, 42, 8, 51],
  mainBbox: [-5, 42, 8, 51],
  centroid: [2, 46],
  overviewItemId: null,
  inheritedOverviewItemId: null,
  genres: [] as { itemId: string; relation: string }[],
  songCount: 0,
  genreCount: 0,
  ...overrides,
});

export const graph = (regions: ReturnType<typeof graphRegion>[]) => ({
  schemaVersion: 2,
  buildYear: 2026,
  minYear: 1600,
  maxYear: 2026,
  tileset: ids.tileset,
  genreHomes: {},
  sources: {
    geography: {
      notice: "Outlines are combined and simplified for vector tiles; each source is credited below.",
      databaseLicense: null,
      dataOffer: null,
      credits: [{ credit: "Natural Earth", license: "Public Domain", licenseUrl: null, sourceUrl: "https://www.naturalearthdata.com/", citation: null }],
    },
  },
  regions,
});

/** Served as is: the app parses it itself, so it must be the wire payload, not the parser's normalized output. */
export const regionIndex = {
  ...graph([
    graphRegion("FR", { name: names.region, genres: [{ itemId: wikidata.punk, relation: "global" }], songCount: 1, genreCount: 1 }),
    graphRegion(ids.formerState, { name: "Soviet Union", startYear: 1922, endYear: 1991 }),
  ]),
  genreHomes: { [wikidata.punk]: ["FR"] },
};
RegionMapIndexSchema.parse(regionIndex);

export const genreOverview = (key: GenreKey) =>
  wire(zV1GenresOverviewRetrieveResponse, {
    uuid: ids[key],
    name: names[key],
    summary: `${names[key]} summary.`,
    description: null,
    summarySourceUrl: null,
    side: null,
    image: null,
    essentialSongs: [],
  });

export const artistSongsPage = {
  overallTotal: 1,
  next: null,
  previous: null,
  results: [song],
  page: 1,
  pageSize: 20,
  totalPages: 1,
};

export const selectionSongsPage = wire(zV1LibrarySongsSelectionRetrieveResponse, artistSongsPage);
