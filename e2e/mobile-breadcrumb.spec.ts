import { expect, test } from "@playwright/test";
import { installApi } from "./support/api";
import { ids } from "./support/fixtures";

let unstubbed: string[] = [];

test.beforeEach(async ({ page }) => {
  ({ unstubbed } = await installApi(page));
});

test.afterEach(() => {
  expect(unstubbed, "API calls with no stub").toEqual([]);
});

test("the zoom breadcrumb sits centred below the search and behind the expanded sheet on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/?genre=${ids.punk}&zoom=${ids.rock}`);
  const crumb = page.locator("nav.gtv-wheel-breadcrumb");
  const search = page.getByRole("combobox");
  await expect(crumb).toBeVisible();
  const crumbBox = await crumb.boundingBox();
  const searchBox = await search.boundingBox();
  if (!crumbBox || !searchBox) throw new Error("breadcrumb or search has no bounding box");
  expect(crumbBox.y).toBeGreaterThanOrEqual(searchBox.y + searchBox.height);
  expect(Math.abs(crumbBox.x + crumbBox.width / 2 - 390 / 2)).toBeLessThanOrEqual(2);

  const point = { x: crumbBox.x + crumbBox.width / 2, y: crumbBox.y + crumbBox.height / 2 };
  const handle = page.getByRole("button", { name: "Resize panel", exact: true });
  await handle.click();
  await expect(handle).toHaveAttribute("aria-expanded", "true");
  await expect.poll(async () => (await page.locator("[data-detail-panel]").boundingBox())!.y).toBeLessThanOrEqual(1);
  expect(await page.evaluate(({ x, y }) => Boolean(document.elementFromPoint(x, y)?.closest("[data-detail-panel]")), point)).toBe(true);
});
