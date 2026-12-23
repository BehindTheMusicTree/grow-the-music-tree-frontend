import { expect, test, type Page } from "@playwright/test";
import { installApi } from "./support/api";
import { ids, names } from "./support/fixtures";
import { APP_TITLE, expectState, expectUrlInvariants } from "./support/invariants";

// The default 30 s is barely above the 25 s that `settledCamera` alone may take.
test.describe.configure({ timeout: 90_000 });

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

/** Waits until the camera reported in `at` stops changing, then returns it. */
async function settledCamera(page: Page) {
  let previous: string | null = null;
  await expect
    .poll(
      () => {
        const at = param(page, "at");
        const settled = at !== null && at === previous;
        previous = at;
        return settled;
      },
      { message: "camera settled on the map", intervals: [500], timeout: 25_000 },
    )
    .toBe(true);
  return param(page, "at");
}

async function panMap(page: Page) {
  const canvas = page.locator("canvas.maplibregl-canvas");
  await expect(canvas).toBeVisible();
  const box = (await canvas.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 120, box.y + box.height / 2 + 60, { steps: 8 });
  await page.mouse.up();
}

test("the Map camera returns with the Map link after a Tree visit and stays off the Tree URL", async ({ page }) => {
  await page.goto("/map");
  await expectState(page, { title: APP_TITLE });
  await panMap(page);
  const camera = await settledCamera(page);
  expect(camera).not.toBeNull();

  await toTree(page);
  await expect(page).toHaveURL((url) => url.pathname === "/");
  await expectUrlInvariants(page);
  expect(new URL(page.url()).searchParams.has("at")).toBe(false);

  const mapLink = page.getByRole("link", { name: "Region map" });
  const href = await mapLink.getAttribute("href");
  expect(new URL(href!, page.url()).searchParams.get("at")).toBe(camera);
  await toMap(page);
  await expect.poll(() => param(page, "at")).toBe(camera);
  await expectUrlInvariants(page);
});

test("a fresh load of a Map URL with `at` opens at that camera", async ({ page }) => {
  await page.goto("/map?at=2,46,3");
  await expectState(page, { title: APP_TITLE });
  await expect(page.locator("canvas.maplibregl-canvas")).toBeVisible();
  await expect.poll(() => param(page, "at")).toBe("2,46,3");

  await page.getByRole("button", { name: "Zoom in", exact: true }).click();
  await expect.poll(async () => {
    const [lng, lat, zoom] = (param(page, "at") ?? "").split(",").map(Number);
    return { lng: Math.round(lng), lat: Math.round(lat), zoom: Math.round(zoom) };
  }).toEqual({ lng: 2, lat: 46, zoom: 4 });
  await expectUrlInvariants(page);
});

test("a Tree genre change leaves the Map link without the old camera", async ({ page }) => {
  await page.goto(`/map?genre=${ids.punk}&at=2,46,3`);
  await expectState(page, { title: APP_TITLE, panel: names.punk });
  await expect(page.locator("canvas.maplibregl-canvas")).toBeVisible();

  await toTree(page);
  await page.route("**/api/grow-proxy/artists/search/**", (route) => route.fulfill({ json: { results: [] } }));
  await page.route("**/api/grow-proxy/library/songs/search/**", (route) => route.fulfill({ json: { results: [] } }));
  const search = page.getByRole("combobox", { name: /Search/ });
  await search.fill(names.jazz);
  await page.getByRole("option", { name: names.jazz, exact: true }).click();
  await expectState(page, { title: APP_TITLE, panel: names.jazz });
  expect(param(page, "genre")).toBe(ids.jazz);

  const href = await page.getByRole("link", { name: "Region map" }).getAttribute("href");
  const link = new URL(href!, page.url());
  expect(link.searchParams.get("genre")).toBe(ids.jazz);
  expect(link.searchParams.has("at")).toBe(false);

  await toMap(page);
  await expect(page).toHaveURL((url) => url.searchParams.get("genre") === ids.jazz);
  await expect.poll(() => param(page, "at")).not.toBe("2,46,3");
  await expectUrlInvariants(page);
});

test("an unchanged genre keeps the Map camera across a Tree visit", async ({ page }) => {
  await page.goto(`/map?genre=${ids.punk}&at=2,46,3`);
  await expectState(page, { title: APP_TITLE, panel: names.punk });
  await expect(page.locator("canvas.maplibregl-canvas")).toBeVisible();

  await toTree(page);
  const href = await page.getByRole("link", { name: "Region map" }).getAttribute("href");
  expect(new URL(href!, page.url()).searchParams.get("at")).toBe("2,46,3");

  await toMap(page);
  expect(await settledCamera(page)).toBe("2,46,3");
  expect(param(page, "genre")).toBe(ids.punk);
  await expectUrlInvariants(page);
});
