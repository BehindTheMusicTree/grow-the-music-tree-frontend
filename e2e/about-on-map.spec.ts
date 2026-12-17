import { expect, test } from "@playwright/test";
import { installApi } from "./support/api";
import { names } from "./support/fixtures";

let unstubbed: string[] = [];

test.beforeEach(async ({ page }) => {
  ({ unstubbed } = await installApi(page));
  await page.route("**/api/grow-proxy/artists/search/**", (route) => route.fulfill({ json: { results: [] } }));
  await page.route("**/api/grow-proxy/library/songs/search/**", (route) => route.fulfill({ json: { results: [] } }));
});

test.afterEach(() => {
  expect(unstubbed, "API calls with no stub").toEqual([]);
});

test("About on the map opens its panel over the map, and choosing a region closes it", async ({ page }) => {
  await page.goto("/map");
  await page.getByRole("link", { name: "About", exact: true }).click();

  const panel = page.getByRole("complementary", { name: "TheMusicTree", exact: true });
  await expect(panel).toBeVisible();
  await expect(page).toHaveURL((url) => url.pathname === "/map" && url.searchParams.has("about"));

  const search = page.getByRole("combobox", { name: "Search the map" });
  await search.fill(names.region);
  await page.getByRole("option", { name: names.region, exact: false }).first().click();
  await expect(page).toHaveURL((url) => url.pathname === "/map" && !url.searchParams.has("about"));
  await expect(panel).toBeHidden();
});
