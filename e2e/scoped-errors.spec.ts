import { expect, test, type Page, type Route } from "@playwright/test";
import { installApi } from "./support/api";
import { ids, names } from "./support/fixtures";

let unstubbed: string[] = [];

test.beforeEach(async ({ page }) => {
  ({ unstubbed } = await installApi(page));
});

test.afterEach(() => {
  expect(unstubbed, "API calls with no stub").toEqual([]);
});

const treeRequest = /\/api\/grow-proxy\/genres\/tree\/?(\?.*)?$/;
const worldToggle = (page: Page) => page.getByRole("button", { name: "World subtree", exact: true });
const treeError = (page: Page) => page.getByRole("alert").filter({ hasText: "Couldn't load the genre tree." });
const toasts = (page: Page) => page.locator("[data-sonner-toast]");

/** Records any dialog that appears from the first document onward, so a popup that closes before an assertion still counts. */
async function recordDialogs(page: Page) {
  await page.addInitScript(() => {
    const seen = { dialog: false };
    (window as unknown as { seenDialog: typeof seen }).seenDialog = seen;
    new MutationObserver(() => {
      if (document.querySelector('[role="dialog"]')) seen.dialog = true;
    }).observe(document, { subtree: true, childList: true });
  });
}

const sawDialog = (page: Page) =>
  page.evaluate(() => (window as unknown as { seenDialog: { dialog: boolean } }).seenDialog.dialog);

test("a tree read that fails once and then succeeds shows the tree with no dialog and no toast", async ({ page }) => {
  await recordDialogs(page);
  let attempts = 0;
  await page.route(treeRequest, (route) => {
    attempts += 1;
    return attempts === 1 ? route.fulfill({ status: 503, json: {} }) : route.fallback();
  });

  await page.goto("/");

  await expect(worldToggle(page)).toBeVisible({ timeout: 15_000 });
  expect(attempts).toBeGreaterThan(1);
  await expect(treeError(page)).toHaveCount(0);
  await expect(toasts(page)).toHaveCount(0);
  expect(await sawDialog(page)).toBe(false);
});

test("a tree read that keeps failing shows one inline Retry, then the tree after Retry", async ({ page }) => {
  let down = true;
  await page.route(treeRequest, (route) => (down ? route.fulfill({ status: 503, json: {} }) : route.fallback()));

  await page.goto("/");

  await expect(treeError(page)).toBeVisible({ timeout: 15_000 });
  await expect(treeError(page).getByRole("button", { name: "Retry" })).toHaveCount(1);
  await expect(toasts(page)).toHaveCount(0);

  down = false;
  await treeError(page).getByRole("button", { name: "Retry" }).click();

  await expect(treeError(page)).toHaveCount(0);
  await expect(worldToggle(page)).toBeVisible();
});

const songSelection = /\/api\/grow-proxy\/library\/songs\/selection\/?(\?.*)?$/;
const shownPanel = (page: Page) => page.locator("[data-detail-panel]");
const songsError = (page: Page) => shownPanel(page).getByRole("alert").filter({ hasText: "Couldn't load" });
const genreOf = (route: Route) => new URL(route.request().url()).searchParams.get("genre");

async function selectGenre(page: Page, name: string) {
  await page.getByRole("combobox", { name: /Search/ }).fill(name);
  await page.getByRole("option", { name, exact: true }).click();
}

test("a song list that fails after another genre is shown leaves the shown genre untouched (#672)", async ({ page }) => {
  await recordDialogs(page);
  let heldPunk: Route | undefined;
  await page.route(songSelection, (route) => {
    if (genreOf(route) !== ids.punk) return route.fallback();
    heldPunk = route;
  });
  // The genre search also queries artists and songs; this test picks a genre, so both answer empty.
  await page.route("**/api/grow-proxy/artists/search/**", (route) => route.fulfill({ json: { results: [] } }));
  await page.route("**/api/grow-proxy/library/songs/search/**", (route) => route.fulfill({ json: { results: [] } }));

  await page.goto(`/?genre=${ids.punk}`);
  await expect.poll(() => heldPunk !== undefined, { message: "punk song list requested" }).toBe(true);

  await selectGenre(page, names.jazz);
  await expect(shownPanel(page)).toContainText(names.jazz);
  await expect(shownPanel(page).getByText(names.song).first()).toBeVisible();

  await heldPunk!.fulfill({ status: 503, json: {} });

  await expect(shownPanel(page)).toContainText(names.jazz);
  await expect(shownPanel(page).getByText(names.song).first()).toBeVisible();
  await expect(songsError(page)).toHaveCount(0);
  await shownPanel(page).getByRole("button", { name: "Extend panel", exact: true }).click();
  await expect(shownPanel(page)).toContainText(names.jazz);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(toasts(page)).toHaveCount(0);
  expect(await sawDialog(page)).toBe(false);
});

test("a failed song list for the shown genre shows one inline Retry and the tree stays clickable", async ({ page }) => {
  await recordDialogs(page);
  let down = true;
  await page.route(songSelection, (route) => (down ? route.fulfill({ status: 503, json: {} }) : route.fallback()));

  await page.goto(`/?genre=${ids.jazz}`);

  await expect(songsError(page)).toBeVisible({ timeout: 15_000 });
  await expect(songsError(page).getByRole("button", { name: "Retry" })).toHaveCount(1);
  await worldToggle(page).click();
  await expect(toasts(page)).toHaveCount(0);
  expect(await sawDialog(page)).toBe(false);

  down = false;
  await songsError(page).getByRole("button", { name: "Retry" }).click();
  await expect(songsError(page)).toHaveCount(0);
  await expect(shownPanel(page).getByText(names.song).first()).toBeVisible();
});
