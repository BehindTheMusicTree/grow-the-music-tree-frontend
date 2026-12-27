import { expect, test } from "@playwright/test";
import { installApi } from "./support/api";
import { ids } from "./support/fixtures";

test.beforeEach(async ({ page }) => {
  await installApi(page);
});

test("/: on a phone the zoom breadcrumb sits centred below the search and under the expanded sheet", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/?genre=${ids.rock}&zoom=${ids.rock}`);
  const crumbs = page.getByRole("navigation", { name: "Breadcrumb" });
  await expect(crumbs).toBeVisible();
  await expect(crumbs.getByRole("button", { name: "All genres" }).locator('svg[viewBox="0 0 551 567"]')).toBeVisible();
  const search = (await page.getByRole("combobox").boundingBox())!;
  const trail = (await crumbs.boundingBox())!;
  expect(trail.y).toBeGreaterThanOrEqual(search.y + search.height);
  expect(Math.abs(trail.x + trail.width / 2 - 390 / 2)).toBeLessThanOrEqual(1);

  const handle = page.getByRole("button", { name: "Resize panel", exact: true });
  await handle.click();
  await expect(handle).toHaveAttribute("aria-expanded", "true");
  await expect.poll(() => page.evaluate(
    ({ x, y }) => document.elementFromPoint(x, y)?.closest("[data-detail-panel]") != null,
    { x: trail.x + trail.width / 2, y: trail.y + trail.height / 2 },
  )).toBe(true);
});
