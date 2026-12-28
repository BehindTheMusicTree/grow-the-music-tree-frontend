import type { Page } from "@playwright/test";
import {
  zV1ArtistsRetrieveResponse,
  zV1ArtistsSearchListResponse,
  zV1GenresSearchListResponse,
  zV1GenresTreeRetrieveResponse,
  zV1LibrarySongsSearchListResponse,
} from "@behindthemusictree/grow-api";
import {
  CriteriaOverviewSchema,
  ReferenceGenreDetailedSchema,
} from "@behindthemusictree/grow-core/genre-tree";
import { installApi } from "./api";
import { artist, ids, names } from "./fixtures";

/**
 * Genre world for the cover and ancestry journeys: a genre with two parents that share a root (a graph, not a
 * single chain), and a commons-licensed cover. Overrides the frozen API world for these routes only.
 */
const uuid = (n: number) => `10000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
export const journey = {
  pop: uuid(1),
  rock: uuid(2),
  left: uuid(3),
  right: uuid(4),
  popChild: uuid(5),
  artist: ids.artist,
} as const;
export const journeyNames = {
  pop: "Picture Pop",
  rock: "Imageless Rock",
  left: "Left branch",
  right: "Right branch",
  artistName: "Cover Artist",
  credit: "Fixture photographer",
} as const;

const image = {
  url: "https://images.test/cover.svg",
  pageUrl: "https://commons.wikimedia.org/wiki/File:Fixture.jpg",
  author: journeyNames.credit,
  license: "CC BY 4.0",
  licenseUrl: "https://creativecommons.org/licenses/by/4.0/",
};
const NOW = "2026-01-01T00:00:00.000Z";
const counts = { genreOnlyTracksCount: 0, genreAndSubgenresTracksCount: { global: 0, regional: 0, all: 0 } };

const criteria = (genreUuid: string, name: string) => ({ uuid: genreUuid, name, wikidataId: null, tmtId: null, isOverview: false });
const rockRef = criteria(journey.rock, journeyNames.rock);
const leftRef = criteria(journey.left, journeyNames.left);
const rightRef = criteria(journey.right, journeyNames.right);

const treeNode = (genreUuid: string, name: string) => ({
  uuid: genreUuid, name, treeName: "global", displayParentId: null, rootId: null, classificationRootId: journey.rock, scene: null,
  isUnacceptedRoot: false, tmtId: null, side: null, isUmbrella: false, wikidataId: null, viewsCount: 0,
});

export const journeyTree = wire(zV1GenresTreeRetrieveResponse, {
  revision: "00000000-0000-4000-8000-000000000010",
  nodes: [
    { ...treeNode(ids.pop, names.pop), classificationRootId: ids.pop, wikidataId: "Q37073" },
    treeNode(journey.rock, journeyNames.rock),
    treeNode(journey.left, journeyNames.left),
    treeNode(journey.right, journeyNames.right),
    treeNode(journey.pop, journeyNames.pop),
  ],
  edges: [
    { parentId: journey.rock, childId: journey.left, type: "classification" },
    { parentId: journey.rock, childId: journey.right, type: "classification" },
    { parentId: journey.left, childId: journey.pop, type: "classification" },
    { parentId: journey.right, childId: journey.pop, type: "classification" },
  ],
});

const popDetail = wire(ReferenceGenreDetailedSchema, {
  ...criteria(journey.pop, journeyNames.pop), side: null, createdOn: NOW, updatedOn: null,
  summary: `${journeyNames.pop} summary. `.repeat(100), parent: leftRef,
  root: { ...rockRef, wikidataId: null },
  ascendants: [{ ascendant: leftRef, degree: 1 }, { ascendant: rightRef, degree: 1 }, { ascendant: rockRef, degree: 2 }],
  ancestorEdges: [
    { parentUuid: journey.rock, childUuid: journey.left }, { parentUuid: journey.rock, childUuid: journey.right },
    { parentUuid: journey.left, childUuid: journey.pop }, { parentUuid: journey.right, childUuid: journey.pop },
  ],
  children: [], classificationParents: [leftRef, rightRef].map((ref) => ({ ...ref, type: "classification" })), classificationRoot: rockRef, catalogue: counts,
  essentialSongs: [], locations: [], regions: [], tracksCount: 0,
});

const rockDetail = wire(ReferenceGenreDetailedSchema, {
  ...criteria(journey.rock, journeyNames.rock), side: null, createdOn: NOW, updatedOn: null,
  summary: `${journeyNames.rock} summary. `.repeat(100), parent: null, root: { ...rockRef, wikidataId: null },
  ascendants: [], ancestorEdges: [], children: [leftRef, rightRef], classificationParents: [], classificationRoot: rockRef, catalogue: counts,
  essentialSongs: [], locations: [], regions: [], tracksCount: 0,
});

const overview = (genreUuid: string, name: string, withImage: boolean) => wire(CriteriaOverviewSchema, {
  uuid: genreUuid, name, summary: `${name} summary. `.repeat(100), description: null, summarySourceUrl: null,
  side: null, image: withImage ? image : null, essentialSongs: [],
});

const searchResult = (genreUuid: string, name: string) => ({
  uuid: genreUuid, name, wikidataId: null, tmtId: null, treeName: "global", root: { uuid: journey.rock, name: journeyNames.rock, wikidataId: null, tmtId: null },
  classificationRoot: null, isUmbrella: false, viewsCount: 0,
});

/** `journeyTree` with a child under the pop genre, which makes it zoomable. */
export const zoomableJourneyTree = wire(zV1GenresTreeRetrieveResponse, {
  ...journeyTree,
  nodes: [...journeyTree.nodes, treeNode(journey.popChild, "Picture Pop child")],
  edges: [...journeyTree.edges, { parentId: journey.pop, childId: journey.popChild, type: "classification" }],
});

function wire<T>(schema: { parse: (input: unknown) => unknown }, input: T): T {
  schema.parse(input);
  return input;
}

/** Installs the frozen API world, then the journey genres on top (later routes win). */
export async function installJourneyWorld(page: Page, { tree = journeyTree }: { tree?: typeof journeyTree } = {}) {
  const { unstubbed } = await installApi(page);
  const json = (data: unknown) => ({ json: data });
  await page.route("https://images.test/**", (route) => route.fulfill({ contentType: "image/svg+xml",
    body: '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="500"><rect width="800" height="500" fill="#589e80"/></svg>' }));
  await page.route(/\/api\/grow-proxy\/genres\/tree\/?(\?.*)?$/, (route) => route.fulfill(json(tree)));
  await page.route(/\/api\/grow-proxy\/genres\/selection-counts\/grouped\/?(\?.*)?$/, (route) => route.fulfill(json({
    results: tree.nodes.filter(({ uuid }) => uuid !== ids.pop)
      .map(({ uuid: genreId }) => ({ genreId, catalogueCount: 0, playableCount: 0 })),
  })));
  await page.route(/\/api\/grow-proxy\/genres\/search\/?(\?.*)?$/, (route) => {
    const q = (new URL(route.request().url()).searchParams.get("q") ?? "").toLowerCase();
    const all = [searchResult(journey.pop, journeyNames.pop), searchResult(journey.rock, journeyNames.rock)];
    return route.fulfill(json(wire(zV1GenresSearchListResponse, all.filter((genre) => genre.name.toLowerCase().includes(q)))));
  });
  // The search field also queries artists and songs; the journeys only pick genres, so both answer empty.
  await page.route(/\/api\/grow-proxy\/artists\/search\/?(\?.*)?$/, (route) => route.fulfill(json(wire(zV1ArtistsSearchListResponse, []))));
  await page.route(/\/api\/grow-proxy\/library\/songs\/search\/?(\?.*)?$/, (route) => route.fulfill(json(wire(zV1LibrarySongsSearchListResponse, []))));
  await page.route(/\/api\/grow-proxy\/genres\/[^/]+\/overview\/?(\?.*)?$/, (route) => {
    const id = new URL(route.request().url()).pathname.split("/").filter(Boolean).at(-2);
    if (id === journey.pop) return route.fulfill(json(overview(journey.pop, journeyNames.pop, true)));
    if (id === journey.rock) return route.fulfill(json(overview(journey.rock, journeyNames.rock, false)));
    return route.fallback();
  });
  await page.route(/\/api\/grow-proxy\/genres\/[^/]+\/?(\?.*)?$/, (route) => {
    const id = new URL(route.request().url()).pathname.split("/").filter(Boolean).at(-1);
    if (id === journey.pop) return route.fulfill(json(popDetail));
    if (id === journey.rock) return route.fulfill(json(rockDetail));
    return route.fallback();
  });
  await page.route(/\/api\/grow-proxy\/artists\/[^/]+\/?(\?.*)?$/, (route) => {
    const id = new URL(route.request().url()).pathname.split("/").filter(Boolean).at(-1);
    if (id !== ids.artist) return route.fallback();
    return route.fulfill(json(wire(zV1ArtistsRetrieveResponse, { ...artist, name: journeyNames.artistName, image })));
  });
  return { unstubbed };
}
