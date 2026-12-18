import { expect, test, type Page } from "@playwright/test";
import {
  CriteriaOverviewSchema,
  ReferenceGenreDetailedSchema,
} from "@behindthemusictree/app-kit/genre-tree";

const genre = { uuid: "00000000-0000-4000-8000-000000000001", name: "Jazz", tmtId: null };
const counts = { genreOnlyTracksCount: 1, genreAndSubgenresTracksCount: { all: 1 } };
const tree = {
  revision: "00000000-0000-4000-8000-000000000003",
  nodes: [{
    uuid: genre.uuid, name: genre.name, treeName: "global", displayParentId: null, rootId: genre.uuid,
    scene: null, isUnacceptedRoot: false, tmtId: null, side: null, isUmbrella: false, wikidataId: null, viewsCount: 0,
  }],
  edges: [],
};
const groupedCounts = { results: [{ genreId: genre.uuid, catalogueCount: 1, playableCount: 1 }] };
const detail = {
  ...genre, wikidataId: null, isOverview: false, summary: "Jazz summary.", parent: null, root: { ...genre, wikidataId: null },
  children: [], ascendants: [], ancestorEdges: [], catalogue: counts, criteriaPlaylist: { uuid: "00000000-0000-4000-8000-000000000002", name: "Jazz", ...counts }, essentialSongs: [], side: null,
  tracksCount: 1, createdOn: "2026-01-01T00:00:00Z", updatedOn: null,
};
ReferenceGenreDetailedSchema.parse(detail);
const overview = {
  ...genre, summary: "Jazz summary.", description: null, summarySourceUrl: null,
  side: null, essentialSongs: [],
};
CriteriaOverviewSchema.parse(overview);

async function openJazz(page: Page, width: number) {
  await page.setViewportSize({ width, height: 844 });
  const unexpectedRequests: string[] = [];
  await page.route("**/api/grow-prototype-proxy/**", async (route) => {
    const path = new URL(route.request().url()).pathname
      .replace("/api/grow-prototype-proxy", "").replace(/\/$/, "");
    const responses: Record<string, unknown> = {
      "/genres/tree": tree,
      "/genres/selection-counts/grouped": groupedCounts,
      [`/genres/${genre.uuid}`]: detail,
      [`/genres/${genre.uuid}/overview`]: overview,
      [`/genres/${genre.uuid}/history`]: [],
      "/playback/context": { country: "FR" },
      "/library/songs": {
        overallTotal: 0, next: null, previous: null, results: [],
        page: 1, pageSize: 20, totalPages: 0,
      },
    };
    if (path === "/genres/selection-counts") {
      const genreId = new URL(route.request().url()).searchParams.get("genre");
      await route.fulfill({ json: { genreId, catalogueCount: 1, playableCount: 1 } });
      return;
    }
    if (!(path in responses)) {
      unexpectedRequests.push(path);
      await route.abort();
      return;
    }
    await route.fulfill({ json: responses[path] });
  });
  await page.goto(`/?genre=${genre.uuid}`);
  return unexpectedRequests;
}

async function headerPaddingTop(page: Page) {
  return page.locator("[data-detail-panel] header").first()
    .evaluate((el) => getComputedStyle(el).paddingTop);
}

function centerOf(box: { x: number; y: number; width: number; height: number } | null) {
  if (!box) throw new Error("search has no bounding box");
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

for (const width of [390, 639, 640, 767]) {
  test(`a full sheet covers the search row and keeps the header compact at ${width}px`, async ({ page }) => {
    const unexpectedRequests = await openJazz(page, width);
    const search = page.getByRole("combobox");
    const account = page.getByRole("button", { name: "Account", exact: true });
    const handle = page.getByRole("button", { name: "Resize panel", exact: true });
    const close = page.getByRole("button", { name: "Close", exact: true });
    // Below md the name moves to the panel header, so the search stays empty and the header offers Close.
    await expect(page.getByRole("heading", { name: "Jazz", exact: true })).toBeVisible();
    await expect(search).toHaveValue("");
    await expect(close).toBeVisible();
    await expect(account).toBeVisible();
    await expect(handle).toHaveAttribute("aria-expanded", "false");
    const peekPadding = await headerPaddingTop(page);
    const point = centerOf(await search.boundingBox());
    await handle.click();
    await expect(handle).toHaveAttribute("aria-expanded", "true");
    // The full sheet hides the search row: it is not visible, cannot take focus, and the panel is hit at its former position.
    await expect(search).toBeHidden();
    const focused = await page.getByRole("combobox", { includeHidden: true }).evaluate((el) => {
      (el as HTMLElement).focus();
      return document.activeElement === el;
    });
    expect(focused).toBe(false);
    expect(await page.evaluate(({ x, y }) => Boolean(document.elementFromPoint(x, y)?.closest("[data-detail-panel]")), point)).toBe(true);
    expect(await headerPaddingTop(page)).toBe(peekPadding);
    await expect(close).toBeVisible();
    await expect(handle).toBeVisible();
    await handle.click();
    await expect(handle).toHaveAttribute("aria-expanded", "false");
    await expect(search).toBeVisible();
    await account.click();
    await expect(page.getByText("Demo account", { exact: true })).toBeVisible();
    expect(unexpectedRequests).toEqual([]);
  });
}

test("closing a full sheet restores the search row", async ({ page }) => {
  const unexpectedRequests = await openJazz(page, 390);
  const search = page.getByRole("combobox");
  await page.getByRole("button", { name: "Resize panel", exact: true }).click();
  await expect(search).toBeHidden();
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Jazz", exact: true })).toBeHidden();
  await expect(search).toBeVisible();
  expect(unexpectedRequests).toEqual([]);
});

test("a full sheet gives the search row back when the viewport passes 768px", async ({ page }) => {
  const unexpectedRequests = await openJazz(page, 390);
  const search = page.getByRole("combobox");
  await page.getByRole("button", { name: "Resize panel", exact: true }).click();
  await expect(search).toBeHidden();
  await page.setViewportSize({ width: 800, height: 844 });
  await expect(search).toBeVisible();
  await expect(search).toHaveValue("Jazz");
  await expect(page.getByRole("button", { name: "Close panel", exact: true })).toBeVisible();
  expect(unexpectedRequests).toEqual([]);
});

test("the selected genre's name stays in the search field from md up", async ({ page }) => {
  const unexpectedRequests = await openJazz(page, 768);
  await expect(page.getByRole("combobox")).toHaveValue("Jazz");
  await expect(page.getByRole("button", { name: "Close panel", exact: true })).toBeVisible();
  expect(unexpectedRequests).toEqual([]);
});
