import { test as base, expect } from "@playwright/test";

export const pop = "10000000-0000-4000-8000-000000000001";
export const rock = "10000000-0000-4000-8000-000000000002";
export const artistUuid = "10000000-0000-4000-8000-000000000003";
const counts = { genreOnlyTracksCount: 0, genreAndSubgenresTracksCount: { global: 0, regional: 0, all: 0 } };
const rockGenre = { uuid: rock, name: "Imageless Rock", tmtId: null };
const genres = [{ uuid: pop, name: "Picture Pop", tmtId: null }, rockGenre];
const left = { uuid: "10000000-0000-4000-8000-000000000004", name: "Left branch" };
const right = { uuid: "10000000-0000-4000-8000-000000000005", name: "Right branch" };
const popAncestry = {
  parent: { ...left, isOverview: false },
  root: { ...rockGenre, wikidataId: null },
  ascendants: [
    { ascendant: left, degree: 1 }, { ascendant: right, degree: 1 }, { ascendant: rockGenre, degree: 2 },
  ],
  ancestorEdges: [
    { parentUuid: rock, childUuid: left.uuid }, { parentUuid: rock, childUuid: right.uuid },
    { parentUuid: left.uuid, childUuid: pop }, { parentUuid: right.uuid, childUuid: pop },
  ],
};
const treeNodes = genres.map((genre) => ({ uuid: genre.uuid, name: genre.name, treeName: "global", displayParentId: null,
  rootId: genre.uuid, scene: null, isUnacceptedRoot: false, tmtId: null, side: null, isUmbrella: false, wikidataId: null, viewsCount: 0 }));
const selectionTree = { revision: "00000000-0000-4000-8000-000000000010", nodes: treeNodes, edges: [] };
const groupedCounts = { results: genres.map((genre) => ({ genreId: genre.uuid, catalogueCount: 0, playableCount: 0 })) };
const image = { url: "https://images.test/cover.svg", pageUrl: "https://commons.wikimedia.org/wiki/File:Fixture.jpg",
  author: "Fixture photographer", license: "CC BY 4.0", licenseUrl: "https://creativecommons.org/licenses/by/4.0/" };
const searchGenres = genres.map((genre, index) => ({ ...genre, wikidataId: null, treeName: "global",
  root: genre, isUmbrella: false, viewsCount: 0 }));
const emptyPage = { overallTotal: 0, results: [], page: 1, pageSize: 50, totalPages: 0, next: null, previous: null };

export const test = base.extend<{ fixtureApi: void }>({
  fixtureApi: [async ({ page }, use) => {
    const unexpected: string[] = [];
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.route("https://images.test/**", (route) => route.fulfill({ contentType: "image/svg+xml",
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="500"><rect width="800" height="500" fill="#589e80"/></svg>' }));
    await page.route("**/api/grow-prototype-proxy/**", async (route) => {
      const url = new URL(route.request().url());
      const path = url.pathname.replace("/api/grow-prototype-proxy/", "");
      let data: unknown;
      if (path === "genres/tree/") data = selectionTree;
      else if (path === "genres/selection-counts/grouped/") data = groupedCounts;
      else if (path === "genres/selection-counts/") data = { genreId: url.searchParams.get("genre"), catalogueCount: 0, playableCount: 0 };
      else if (path === "regions/map/genres/") data = [];
      else if (path === "genres/search/") data = searchGenres.filter((genre) => genre.name.toLowerCase().includes((url.searchParams.get("q") ?? "").toLowerCase()));
      else if (path === "artists/search/") data = [];
      else if (path === "library/songs/search/") data = [];
      else if (path === "library/songs/" || path === "library/songs/selection/") data = emptyPage;
      else if (path === `artists/${artistUuid}/genre-counts/`) data = [];
      else if (path === `artists/${artistUuid}/`) data = {
        uuid: artistUuid, name: "Cover Artist", musicbrainzArtistId: null, type: "person", country: null,
        beginYear: null, endYear: null, ended: false, links: [], members: [], memberOf: [], albums: [],
        tracksCount: 0, playableTracksCount: 0, image, origin: null, createdOn: "2026-01-01T00:00:00Z", updatedOn: null,
      };
      else {
        const genre = genres.find((genre) => path === `genres/${genre.uuid}/` || path === `genres/${genre.uuid}/overview/`);
        if (genre) {
          data = path.endsWith("/overview/") ? {
            ...genre, summary: `${genre.name} summary. `.repeat(100), description: null, summarySourceUrl: null,
            side: null, essentialSongs: [], image: genre.uuid === pop ? image : null,
          } : { ...genre, isOverview: false, summary: null, children: [],
            ...(genre.uuid === pop ? popAncestry : { parent: null, ascendants: [], ancestorEdges: [], root: { ...genre, wikidataId: null } }),
            catalogue: counts, criteriaPlaylist: { uuid: genre.uuid, name: genre.name, ...counts }, essentialSongs: [], tracksCount: 0, updatedOn: null,
            side: null, createdOn: "2026-01-01T00:00:00Z", wikidataId: null };
        } else {
          unexpected.push(`${route.request().method()} ${path}${url.search}`);
          await route.fulfill({ status: 500, json: { error: "Unexpected fixture request" } });
          return;
        }
      }
      await route.fulfill({ json: data });
    });
    await use();
    expect(unexpected, "all API calls must have deterministic fixtures").toEqual([]);
    expect(errors, "browser runtime errors").toEqual([]);
  }, { auto: true }],
});
export { expect };
