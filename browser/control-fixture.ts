import { expect, type Page } from "@playwright/test";

/** Opens the pop/core wheel on the frozen 1,739-row control fixture that the gesture checks are
 * budgeted against. The World fixture (18,934 rows) is opened only by specs that measure World. */
export async function openControl(page: Page, origin = "") {
  await page.goto(`${origin}/?fixture=control`);
  await expect(page.locator('[data-pop-core-fixture="control"][data-source-rows="1739"]')).toBeAttached();
}
