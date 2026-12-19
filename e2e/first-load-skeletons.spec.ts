import { expect, test, type Page } from "@playwright/test";
import genealogy from "../src/schemas/api/genealogy.fixture.json";
import { installApi } from "./support/api";
import { regionIndex } from "./support/fixtures";

let unstubbed: string[] = [];

test.beforeEach(async ({ page }) => {
  ({ unstubbed } = await installApi(page));
});

test.afterEach(() => {
  expect(unstubbed, "API calls with no stub").toEqual([]);
});

/** Holds a route until the test releases it, so the busy state is observed rather than raced. */
function holdRoute(page: Page, pattern: RegExp, body: unknown) {
  let release!: () => void;
  const released = new Promise<void>((resolve) => {
    release = resolve;
  });
  void page.route(pattern, async (route) => {
    await released;
    await route.fulfill({ json: body });
  });
  return release;
}

const busy = (page: Page, name: string) => page.getByRole("region", { name });

test("the genealogy keeps its area while the snapshot loads, then shows the chart", async ({ page }) => {
  const release = holdRoute(page, /\/api\/grow-proxy\/genealogy\/?(\?.*)?$/, genealogy);
  await page.goto("/genealogy");

  const placeholder = busy(page, "Loading genealogy");
  await expect(placeholder).toHaveAttribute("aria-busy", "true");
  // Hydration swaps the prerendered placeholder for an identical one, which can detach the node being measured.
  await expect.poll(async () => (await placeholder.boundingBox())?.height ?? 0).toBeGreaterThan(200);

  release();
  await expect(placeholder).toHaveCount(0);
});

test("the region map keeps its area while the index loads, then shows the map", async ({ page }) => {
  const release = holdRoute(page, /\/api\/grow-proxy\/regions\/map\/?(\?.*)?$/, regionIndex);
  await page.goto("/map");

  const placeholder = busy(page, "Loading region map");
  await expect(placeholder).toHaveAttribute("aria-busy", "true");
  await expect.poll(async () => (await placeholder.boundingBox())?.height ?? 0).toBeGreaterThan(200);

  release();
  await expect(placeholder).toHaveCount(0);
  await expect(page.getByRole("combobox", { name: "Search the map" })).toBeVisible();
});
