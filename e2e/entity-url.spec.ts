import { expect, test, type Page } from "@playwright/test";
import { installApi } from "./support/api";
import { ids, names } from "./support/fixtures";
import { APP_TITLE, expectState, expectUrlInvariants } from "./support/invariants";

let unstubbed: string[] = [];

test.beforeEach(async ({ page }) => {
  ({ unstubbed } = await installApi(page));
});

test.afterEach(() => {
  expect(unstubbed, "API calls with no stub").toEqual([]);
});

const toMap = async (page: Page) => {
  await page.getByRole("link", { name: "Region map" }).click();
  await expect(page).toHaveURL((url) => url.pathname === "/map");
};
const toTree = async (page: Page) => {
  await page.getByRole("link", { name: "GrowTheMusicTree home" }).click();
  await expect(page).toHaveURL((url) => url.pathname === "/");
};
const param = (page: Page, key: string) => new URL(page.url()).searchParams.get(key);

test("a former-state link preserves the other map selections without adding history", async ({ page }) => {
  await page.goto("/");
  await page.goto(`/map?region=${ids.formerState}&artist=${ids.artist}&at=2,46,3`);
  await expect(page).toHaveURL((url) => !url.searchParams.has("region"));
  await expectState(page, { title: names.artist, panel: names.artist });
  expect(param(page, "at")).toBe("2,46,3");
  expect(param(page, "artist")).toBe(ids.artist);
  await page.goBack();
  await expect(page).toHaveURL("/");
});

test("the map button toggles night shading without navigation and remembers it across views", async ({ page }) => {
  await page.goto(`/?genre=${ids.punk}`);
  await expectState(page, { title: APP_TITLE, panel: names.punk });
  await toMap(page);
  await expectState(page, { title: APP_TITLE, panel: names.punk });

  const mapButton = page.getByRole("button", { name: "Region map", exact: true });
  await expect(mapButton).toHaveAttribute("aria-pressed", "false");
  await expect(page.getByRole("button", { name: "Night mode", exact: true })).toHaveCount(0);
  const before = await page.evaluate(() => history.length);
  await mapButton.click();
  await expect(mapButton).toHaveAttribute("aria-pressed", "true");
  await expect(mapButton.getByTestId("map-mark-night-shade")).toBeVisible();
  expect(param(page, "genre")).toBe(ids.punk);
  expect(await page.evaluate(() => history.length)).toBe(before);

  await toTree(page);
  await expectState(page, { title: APP_TITLE, panel: names.punk });
  await expect(page.getByRole("link", { name: "Region map" }).getByTestId("map-mark-night-shade")).toBeVisible();
  await toMap(page);
  await expect(mapButton).toHaveAttribute("aria-pressed", "true");
  // The first framing may write `at` after the toggle; the toggle itself must not move it afterwards.
  await expect.poll(() => param(page, "at"), { message: "map framed the genre", timeout: 25_000 }).not.toBeNull();
  const camera = param(page, "at");
  await mapButton.click();
  await expect(mapButton).toHaveAttribute("aria-pressed", "false");
  expect(param(page, "at")).toBe(camera);
  await expect(mapButton.getByTestId("map-mark-night-shade")).toHaveCount(0);
});

test("navigation icons fill their buttons and About stays smaller", async ({ page }) => {
  await page.goto("/");
  await expectState(page, { title: APP_TITLE });
  const tree = page.getByRole("link", { name: "GrowTheMusicTree home" });
  const map = page.getByRole("link", { name: "Region map" });
  const about = page.getByRole("link", { name: "About", exact: true });
  const treeBox = (await tree.boundingBox())!;
  const mapBox = (await map.boundingBox())!;
  const aboutBox = (await about.boundingBox())!;
  expect(aboutBox.width / treeBox.width).toBeCloseTo(0.8, 2);
  expect(aboutBox.height / treeBox.height).toBeCloseTo(0.8, 2);
  expect((await tree.locator("img").boundingBox())!.width).toBeCloseTo(treeBox.width);
  expect((await map.locator("img").boundingBox())!.width).toBeCloseTo(mapBox.width);
  expect((await about.locator("svg").boundingBox())!.width).toBeCloseTo(aboutBox.width);
});

for (const [kind, id, panel, title] of [
  ["artist", ids.artist, names.artist, names.artist],
  ["song", ids.song, names.song, names.songTab],
] as const) {
  test(`${kind}: tree → map → back → forward → tree keeps the panel and title`, async ({ page }) => {
    await page.goto(`/?${kind}=${id}`);
    await expectState(page, { title, panel });

    await toMap(page);
    await expect(page).toHaveURL(/\/map\?/);
    expect(param(page, kind)).toBe(id);
    await expectState(page, { title, panel });

    await page.goBack();
    await expect(page).toHaveURL(new RegExp(`/\\?${kind}=`));
    await expectState(page, { title, panel });

    await page.goForward();
    await expect(page).toHaveURL(/\/map\?/);
    await expectState(page, { title, panel });

    await toTree(page);
    await expect(page).toHaveURL(new RegExp(`^[^?]*/\\?${kind}=`));
    expect(param(page, kind)).toBe(id);
    await expectState(page, { title, panel });
  });
}

test.describe("touch search", () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });

  test("tapping a tree search result releases focus and opens the genre panel", async ({ page }) => {
    await page.goto("/");
    const search = page.getByRole("combobox", { name: /search/i });
    await search.tap();
    await search.fill("punk");
    await expect(search).toBeFocused();

    await page.getByRole("option", { name: names.punk, exact: true }).tap();

    await expect(search).not.toBeFocused();
    await expectState(page, { title: APP_TITLE, panel: names.punk });
  });
});

test("genre: tree → map frames the region and keeps the genre panel", async ({ page }) => {
  await page.goto(`/?genre=${ids.punk}`);
  await expectState(page, { title: APP_TITLE, panel: names.punk });
  await toMap(page);
  expect(param(page, "genre")).toBe(ids.punk);
  await expectState(page, { title: APP_TITLE, panel: names.punk });
  await expect(page.locator("canvas.maplibregl-canvas")).toBeVisible();
  await expect(page.getByText("This genre has no region on the map.")).toHaveCount(0);
});

test("artist filter + genre: survives tree → map → tree, and both titles follow the genre panel", async ({ page }) => {
  await page.goto(`/?artist=${ids.artist}&genre=${ids.punk}`);
  await expectState(page, { title: APP_TITLE, panel: names.punk });
  await toMap(page);
  expect(param(page, "artist")).toBe(ids.artist);
  expect(param(page, "genre")).toBe(ids.punk);
  await expectState(page, { title: APP_TITLE, panel: names.punk });
  await toTree(page);
  expect(param(page, "artist")).toBe(ids.artist);
  expect(param(page, "genre")).toBe(ids.punk);
  await expectState(page, { title: APP_TITLE, panel: names.punk });
});

test("panning the map writes `at` without adding history entries", async ({ page }) => {
  await page.goto("/map");
  const canvas = page.locator("canvas.maplibregl-canvas");
  await expect(canvas).toBeVisible();
  const before = await page.evaluate(() => history.length);
  const box = (await canvas.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 120, box.y + box.height / 2 + 60, { steps: 8 });
  await page.mouse.up();
  await expect.poll(() => param(page, "at")).not.toBeNull();
  expect(await page.evaluate(() => history.length)).toBe(before);
  await expectUrlInvariants(page);
});

test("closing the panel clears the entity params and restores the base title", async ({ page }) => {
  await page.goto(`/map?artist=${ids.artist}`);
  await expectState(page, { title: names.artist, panel: names.artist });
  await page.getByRole("button", { name: "Close panel" }).click();
  await expect.poll(() => param(page, "artist")).toBeNull();
  await expectState(page, { title: APP_TITLE });
});

test("shared links open directly on each view", async ({ page }) => {
  for (const path of [`/?song=${ids.song}`, `/map?song=${ids.song}`, `/map?artist=${ids.artist}`, `/?genre=${ids.punk}`]) {
    await page.goto(path);
    const panel = path.includes("song") ? names.song : path.includes("artist") ? names.artist : names.punk;
    const title = path.includes("song") ? names.songTab : path.includes("artist") ? names.artist : APP_TITLE;
    await expectState(page, { title, panel });
  }
});

test("a genre without a region says so on the map", async ({ page }) => {
  await page.goto(`/map?genre=${ids.jazz}`);
  await expect(page.getByText("This genre has no region on the map.")).toBeVisible();
  await expectState(page, { title: APP_TITLE, panel: names.jazz });
});

test("artist origin links to its region on the map and leaves the artist panel", async ({ page }) => {
  await page.goto(`/?artist=${ids.artist}`);
  await expectState(page, { title: names.artist, panel: names.artist });
  await page.getByRole("complementary", { name: names.artist }).getByRole("link", { name: "Paris" }).click();
  await expect(page).toHaveURL(/\/map\?/);
  expect(param(page, "region")).toBe("FR");
  expect(param(page, "artist")).toBeNull();
  await expectUrlInvariants(page);
});
