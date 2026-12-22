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

    const offset = async () => {
      const nodeBox = (await node.boundingBox())!;
      const mainBox = (await page.getByRole("main").boundingBox())!;
      const panelBox = (await panel.boundingBox())!;
      const left = sheet ? mainBox.x : panelBox.x + panelBox.width;
      const bottom = sheet ? panelBox.y : mainBox.y + mainBox.height;
      return Math.max(
        Math.abs(nodeBox.x + nodeBox.width / 2 - (left + mainBox.x + mainBox.width) / 2),
        Math.abs(nodeBox.y + nodeBox.height / 2 - (mainBox.y + bottom) / 2),
      );
    };
    await expect.poll(offset).toBeLessThanOrEqual(12);
  });
}
