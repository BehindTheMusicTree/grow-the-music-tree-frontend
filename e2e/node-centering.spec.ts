import { expect, test, type Page } from "@playwright/test";
import { installApi } from "./support/api";
import { ids } from "./support/fixtures";

let unstubbed: string[] = [];

test.beforeEach(async ({ page }) => {
  ({ unstubbed } = await installApi(page));
});

test.afterEach(() => {
  expect(unstubbed, "API calls with no stub").toEqual([]);
});

// Distance between the node's center and the center of the area the open panel leaves visible.
async function centerOffset(page: Page, genreId: string, sheet: boolean) {
  const nodeBox = (await page.locator(`[id="group-${genreId}"]`).boundingBox())!;
  const mainBox = (await page.getByRole("main").boundingBox())!;
  const panelBox = (await page.locator("[data-detail-panel]").boundingBox())!;
  const left = sheet ? mainBox.x : panelBox.x + panelBox.width;
  const bottom = sheet ? panelBox.y : mainBox.y + mainBox.height;
  return Math.max(
    Math.abs(nodeBox.x + nodeBox.width / 2 - (left + mainBox.x + mainBox.width) / 2),
    Math.abs(nodeBox.y + nodeBox.height / 2 - (mainBox.y + bottom) / 2),
  );
}

for (const { name, width, height, sheet } of [
  { name: "above the mobile sheet", width: 390, height: 844, sheet: true },
  { name: "beside the desktop panel", width: 1400, height: 900, sheet: false },
]) {
  test(`the first tap with the panel closed centers the node ${name}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto("/");
    const panel = page.locator("[data-detail-panel]");
    await expect(panel).toHaveAttribute("data-collapsed", "true");
    const node = page.locator(`[id="group-${ids.punk}"]`);
    await node.click();
    await expect(panel).toHaveAttribute("data-collapsed", "false");

    await expect.poll(() => centerOffset(page, ids.punk, sheet)).toBeLessThanOrEqual(12);
  });

  test(`opening a genre URL centers the node ${name}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto(`/?genre=${ids.punk}`);
    await expect(page.locator("[data-detail-panel]")).toHaveAttribute("data-collapsed", "false");
    await expect(page.locator(`[id="group-${ids.punk}"]`)).toBeVisible();
    // Only a node at rest counts: a single sample would pass while it crosses the center on its way elsewhere.
    let previous = Infinity;
    const restingOffset = async () => {
      const current = await centerOffset(page, ids.punk, sheet);
      const resting = Math.abs(current - previous) < 1;
      previous = current;
      return resting ? current : Infinity;
    };
    await expect.poll(restingOffset, { intervals: [1_500] }).toBeLessThanOrEqual(12);
  });
}
