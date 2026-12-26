import { expect, test } from "@playwright/test";
import { installApi } from "./support/api";
import { ids, names } from "./support/fixtures";
import { APP_TITLE, expectState } from "./support/invariants";

const SELECTION_COUNTS = /\/api\/grow-proxy\/genres\/selection-counts\/?(\?.*)?$/;
const UNAVAILABLE_ENVELOPE = {
  message: "Genre selection counts are not available yet",
  code: "genre_selection_counts_unavailable",
  details: { code: "genre_selection_counts_unavailable" },
};

let unstubbed: string[] = [];

test.beforeEach(async ({ page }) => {
  ({ unstubbed } = await installApi(page));
});

test.afterEach(() => {
  expect(unstubbed, "API calls with no stub").toEqual([]);
});

test("Jazz without artist: failed play counts show Retry, then recover without zero actions", async ({ page }) => {
  let failing = true;
  let failures = 0;
  // Registered after installApi, so it runs first; anything it does not fail falls through to the 200 fixture.
  await page.route(SELECTION_COUNTS, (route) => {
    const url = new URL(route.request().url());
    const directJazz = url.searchParams.get("genre") === ids.jazz && url.searchParams.get("coverage") === "genre_only" && !url.searchParams.has("artist");
    if (!failing || !directJazz) return route.fallback();
    failures += 1;
    return route.fulfill({ status: 503, json: UNAVAILABLE_ENVELOPE });
  });

  await page.goto(`/?genre=${ids.jazz}`);
  await expectState(page, { title: APP_TITLE, panel: names.jazz });
  const panel = page.getByRole("complementary", { name: names.jazz });
  const unavailable = panel.getByText("Play counts unavailable", { exact: true });
  await expect(unavailable).toBeVisible();
  expect(failures).toBeGreaterThan(0);
  // The action's accessible name carries its count ("Genre 1"), so match the count, and reject a zero.
  const genreAction = panel.getByRole("button", { name: /^Genre \d+$/ });
  await expect(genreAction).toHaveCount(0);

  // The tree writes its camera once it has centered the genre, possibly after the panel is up.
  await expect(page).toHaveURL(/view=/);
  const url = page.url();
  failing = false;
  await panel.getByRole("button", { name: "Retry", exact: true }).click();
  await expect(unavailable).toHaveCount(0);
  await expect(panel.getByRole("button", { name: /^Genre [1-9]\d*$/ })).toBeVisible();
  expect(page.url()).toBe(url);
});
